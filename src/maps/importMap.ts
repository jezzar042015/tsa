/**
 * Reads uploaded map files into layers (GeoJSON features in WGS84) and finds the boundary.
 *
 * - `.geojson` / `.json` files, one layer each (several can be chosen at once);
 * - a `.zip` of `.geojson` / `.json` files (folders allowed), unzipped with fflate;
 * - a Shapefile `.zip`, or `.shp` + `.dbf` (+ `.prj`, `.cpg`), and `.topojson`: converted with
 *   mapshaper (loaded on demand) and reprojected with `-proj wgs84`;
 * - a mapshaper snapshot (`.msx`, on its own): each of its layers becomes a layer (named
 *   after it), converted like the above; the file itself is returned as `source`.
 *
 * Layer names come from file names without the code prefix ("AJEJD - Houses.json" → "Houses").
 * Empty and non-GeoJSON files are skipped with a note. Detail layers keep every feature; the
 * boundary must be polygons (see `detectBoundary`).
 */
import { unzipSync } from 'fflate'
import type { MapSource } from '@/db'
import { isLonLat, MAP_MESSAGES, MapImportError } from './geo'
import {
  detectBoundary,
  makeLayer,
  parseFileName,
  splitSingleFile,
  toFeatures,
  type BoundaryPick,
  type ImportedLayer,
} from './layers'
import { loadMapshaper, type MapshaperLoader } from './loadMapshaper'

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

export interface ImportedMap {
  layers: ImportedLayer[]
  /** Detected boundary layer (index into `layers`), or null: the user picks. */
  boundary: BoundaryPick
  /** "AJEJD" from "AJEJD - Houses.json" or "AJEJD - .zip", if the names carry one. */
  code: string | null
  /** "Skipped readme.txt (not GeoJSON)", "Skipped Notes.json (empty)". */
  notes: string[]
  /** What was chosen, for the summary: "AJEJD - .zip". */
  label: string
  /** The uploaded `.msx` snapshot, kept as the editing source; null for any other upload. */
  source: MapSource | null
}

type Source = { name: string; text: string; converted: boolean }

const ext = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''
const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path
const isJunk = (path: string) =>
  path.endsWith('/') || path.startsWith('__MACOSX/') || baseName(path).startsWith('.')

const decode = (data: Uint8Array | ArrayBuffer | string) =>
  typeof data === 'string' ? data : new TextDecoder().decode(data)

async function convert(
  loader: MapshaperLoader,
  input: Record<string, string | Uint8Array>,
  main: string,
): Promise<Source[]> {
  let mapshaper
  try {
    mapshaper = await loader()
  } catch {
    throw new MapImportError('The map converter couldn’t load. Check your connection and try again.')
  }
  let out: Record<string, string | ArrayBuffer | Uint8Array>
  try {
    // One output file per layer, named after it; always FeatureCollections.
    out = await mapshaper.applyCommands(
      `-i ${JSON.stringify(main)} -proj wgs84 -o format=geojson geojson-type=FeatureCollection`,
      input,
    )
  } catch (e) {
    const message = e instanceof Error ? e.message : ''
    if (/coordinate system is unknown/i.test(message)) {
      throw new MapImportError(MAP_MESSAGES.noProjection)
    }
    throw new MapImportError(MAP_MESSAGES.unreadable)
  }
  return Object.entries(out).map(([name, data]) => ({ name, text: decode(data), converted: true }))
}

/**
 * Reads the chosen file(s) into layers. Throws `MapImportError` (message for people) when
 * nothing usable is found. `loader` is for tests (Node's mapshaper).
 */
export async function importMapFiles(
  files: readonly File[],
  { loader = loadMapshaper }: { loader?: MapshaperLoader } = {},
): Promise<ImportedMap> {
  if (files.length === 0) throw new MapImportError(MAP_MESSAGES.unsupported)
  const total = files.reduce((sum, f) => sum + f.size, 0)
  if (total > MAX_UPLOAD_BYTES) throw new MapImportError(MAP_MESSAGES.tooBig)

  const notes: string[] = []
  const sources: Source[] = []
  const skip = (name: string, why: string) => notes.push(`Skipped ${baseName(name)} (${why})`)
  const label = files.length === 1 ? files[0]!.name : `${files.length} files`
  let zipCode: string | null = null
  let source: MapSource | null = null

  // A mapshaper snapshot holds a whole session: it can't be merged with other files.
  if (files.some((f) => ext(f.name) === 'msx')) {
    if (files.length > 1) throw new MapImportError(MAP_MESSAGES.msxAlone)
    const file = files[0]!
    const bytes = new Uint8Array(await file.arrayBuffer())
    zipCode = parseFileName(file.name).code
    source = { name: file.name, blob: new Blob([bytes], { type: 'application/octet-stream' }) }
    sources.push(...(await convert(loader, { [file.name]: bytes }, file.name)))
  }

  // Shapefiles chosen as separate files: .shp with its .dbf (+ .prj, .cpg).
  const byExt = new Map(files.map((f) => [ext(f.name), f]))
  const shp = byExt.get('shp')
  if (shp) {
    const dbf = byExt.get('dbf')
    if (!dbf) throw new MapImportError(MAP_MESSAGES.needDbf)
    const stem = shp.name.replace(/\.[^.]+$/, '')
    const input: Record<string, string | Uint8Array> = {
      [`${stem}.shp`]: new Uint8Array(await shp.arrayBuffer()),
      [`${stem}.dbf`]: new Uint8Array(await dbf.arrayBuffer()),
    }
    const prj = byExt.get('prj')
    const cpg = byExt.get('cpg')
    if (prj) input[`${stem}.prj`] = await prj.text()
    if (cpg) input[`${stem}.cpg`] = await cpg.text()
    sources.push(...(await convert(loader, input, `${stem}.shp`)))
  }

  for (const file of files) {
    const e = ext(file.name)
    if (e === 'msx') continue // read above
    if (['shp', 'dbf', 'prj', 'cpg', 'shx'].includes(e)) {
      if (!shp) skip(file.name, 'a Shapefile needs its .shp and .dbf')
      continue
    }
    if (e === 'zip') {
      zipCode ??= parseFileName(file.name).code
      const bytes = new Uint8Array(await file.arrayBuffer())
      let entries: Record<string, Uint8Array>
      try {
        entries = unzipSync(bytes)
      } catch {
        throw new MapImportError(MAP_MESSAGES.unreadable)
      }
      const names = Object.keys(entries).filter((n) => !isJunk(n))
      if (names.some((n) => ext(n) === 'shp')) {
        // A Shapefile zip: mapshaper reads it whole (it finds the .prj inside).
        sources.push(...(await convert(loader, { [file.name]: bytes }, file.name)))
        continue
      }
      for (const name of names) {
        const x = ext(name)
        if (x === 'geojson' || x === 'json') {
          sources.push({ name, text: decode(entries[name]!), converted: false })
        } else if (x === 'topojson') {
          sources.push(...(await convert(loader, { [baseName(name)]: decode(entries[name]!) }, baseName(name))))
        } else {
          skip(name, 'not GeoJSON')
        }
      }
    } else if (e === 'geojson' || e === 'json') {
      sources.push({ name: file.name, text: await file.text(), converted: false })
    } else if (e === 'topojson') {
      sources.push(...(await convert(loader, { [file.name]: await file.text() }, file.name)))
    } else {
      skip(file.name, 'not a map file')
    }
  }

  // Parse each source into a layer.
  let layers: ImportedLayer[] = []
  let code: string | null = zipCode
  for (const src of sources) {
    let json: unknown
    try {
      json = JSON.parse(src.text)
    } catch {
      skip(src.name, 'not valid GeoJSON')
      continue
    }
    if ((json as { type?: string })?.type === 'Topology') {
      const name = baseName(src.name).replace(/\.[^.]+$/, '.topojson')
      const converted = await convert(loader, { [name]: src.text }, name)
      for (const c of converted) {
        const layer = toLayer(c, notes)
        if (layer) layers.push(layer)
      }
      continue
    }
    const parsed = parseFileName(src.name)
    code ??= parsed.code
    const layer = toLayer({ ...src }, notes, json)
    if (layer) layers.push(layer)
  }

  if (layers.length === 0) {
    throw new MapImportError(notes.length ? `No map layers found. ${notes.join('. ')}.` : MAP_MESSAGES.noPolygons)
  }
  if (!layers.some((l) => l.counts.polygon > 0)) throw new MapImportError(MAP_MESSAGES.noPolygons)

  // One file holding everything: its largest polygon is the boundary.
  if (layers.length === 1) layers = splitSingleFile(layers[0]!) ?? layers
  // Unique layer names ("Roads", "Roads 2"): the mapshaper URLs go by name.
  const seen = new Map<string, number>()
  for (const l of layers) {
    const key = l.name.toLowerCase()
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    if (n > 1) l.name = `${l.name} ${n}`
  }

  return { layers, boundary: detectBoundary(layers), code, notes, label, source }
}

function toLayer(src: Source, notes: string[], parsed?: unknown): ImportedLayer | null {
  let json = parsed
  if (json === undefined) {
    try {
      json = JSON.parse(src.text)
    } catch {
      notes.push(`Skipped ${baseName(src.name)} (not valid GeoJSON)`)
      return null
    }
  }
  const features = toFeatures(json)
  const { name } = parseFileName(src.name)
  const layer = makeLayer(name || 'Layer', baseName(src.name), features)
  if (!layer) {
    notes.push(`Skipped ${baseName(src.name)} (empty)`)
    return null
  }
  if (!isLonLat(layer.bbox)) {
    throw new MapImportError(src.converted ? MAP_MESSAGES.noProjection : MAP_MESSAGES.badCoords)
  }
  return layer
}
