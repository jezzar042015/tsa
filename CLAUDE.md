# TSA — Territory Servant Assistant

Browser-only app for a congregation to track field service territory coverage. Shown as
"TSA" (tab titles "<Page> · TSA", PWA short name); full name "Territory Servant Assistant"
(PWA name "TSA — Territory Servant Assistant"). It used to be called Territory Coverage.

**Never rename the IndexedDB database:** it is still `territory-coverage` (`DEFAULT_DB_NAME`
in `src/db/database.ts`); a new name would open an empty database and leave everyone's data
behind.

## Stack

Vue 3 + TypeScript (strict), Tailwind CSS v4 (`@tailwindcss/vite`), Pinia, Vue Router,
vite-plugin-pwa (injectManifest, `src/sw.ts`), Vitest, d3-geo (map viewer), fflate (unzipping map
uploads) and mapshaper (Shapefile/TopoJSON conversion and the editor in `public/mapshaper/`). Client-only: no backend, no server API.
PWA first; an Electron wrapper comes later.

## Data layer

IndexedDB via Dexie (`src/db/database.ts`, class `TerritoryDB`). Schema `version(5)`
(`SCHEMA_VERSION`, exported from `@/db`): v2 added `Group.short_name` (filled from
`group_name`) and `Territory.archived_at` (filled with null); v3 added the `snapshots` table
(one safety snapshot, see Backup and restore); v4 turned maps into layers (each single map
became its territory's `boundary` layer named "Boundary", in the data and the snapshot;
`legacyMapToLayer`); v5 added `Coverage.started_not_completed` (filled with false, in the data
and the snapshot).

- **Boundary:** stores and components import from `@/db` only: the `repos` instance,
  `loadSampleData` and the types. Never import `dexie` or files inside `src/db/`. ESLint
  enforces this (`app/db-boundary`).
- **Repositories** (`src/db/repositories/types.ts`, built by `createRepositories(db)`):
  - `groups`: list, get, create, update, remove. Names and short names are each unique
    ignoring case (`DUPLICATE_NAME`, `DUPLICATE_SHORT_NAME`). An empty short name means the
    full name (and follows a rename). Remove throws `GROUP_IN_USE` if any territory or
    coverage row uses the group.
  - `territories`: list (by code, archived included), get, getByCode, create, update,
    archive(id, date), restore, remove. Codes are stored trimmed and UPPERCASE; duplicates
    throw `DUPLICATE_CODE`. Archive throws `OPEN_COVERAGE_EXISTS` ("Complete the open
    assignment first.") while assigned. Remove deletes permanently, with the territory's
    coverage and maps, in one transaction.
  - `maps` (map layers): territoryIdsWithMaps, getLayers (boundary first), getBoundary,
    replaceLayers (replaces all of a territory's layers; INVALID_MAP unless exactly one
    polygon boundary; NOT_FOUND), remove, listAll (without blobs), listBoundaries.
  - `coverage`: list (every row), listByTerritory, listInRange(start, end) (rows active in the range),
    listOpen, assign, complete, addPastCompletion (migration row; null group means the
    territory's own group), update, restore(row) (puts a removed row back with its id, for
    undo), remove. Every write validates with
    `src/domain/coverageRules.ts` inside one `rw` transaction, so check and write can't race.
  - `settings`: typed get/set/getAll with defaults (`lastBackupAt` = null, `paperSize` =
    'letter' | 'a4', default 'letter', the S-13 paper; a backup with another value is damaged;
    `congregationName`, default "My Congregation", on the S-13 as-of report).
  - `backup`: readAll (every data table), counts, replaceAll(tables, { snapshot }) (one `rw`
    transaction over every table; with `snapshot`, the current data is saved first in the
    same transaction), snapshotInfo, restoreSnapshot (puts it back and deletes it). Rows
    aren't checked here: `parseBackup` validates first.
- **Errors:** writes throw `DomainError` (`src/domain/errors.ts`) with a `code` and a
  friendly `message`. Codes: `OPEN_COVERAGE_EXISTS`, `COMPLETED_BEFORE_ASSIGNED`,
  `DUPLICATE_CODE`, `DUPLICATE_NAME`, `DUPLICATE_SHORT_NAME`, `FUTURE_DATE`, `GROUP_IN_USE`,
  `INVALID_DATE`, `INVALID_MAP`, `NOT_FOUND`, `REQUIRED` (empty code, name or group name),
  `TERRITORY_ARCHIVED`.
- **No proxies into IndexedDB:** a Vue reactive proxy can't be stored (`DataCloneError: [object
  Array] could not be cloned`). Hold data headed for the database (upload and backup previews)
  in `shallowRef` / `markRaw`, and `toRaw` it in the store before writing; repositories copy
  arrays they store.
- **Null isn't indexed:** IndexedDB doesn't index `null`, so open coverage
  (`date_completed === null`) can't be found through the `date_completed` index. Query by
  `territory_id` (or scan) and filter. The same goes for migration rows
  (`date_assigned === null`).
- **Persistence:** `requestPersistence()` (`src/db/persist.ts`) runs once at startup; the
  result lives in `useAppStore().storage` and shows on the Settings page.
- **Sample data:** `src/db/seed.ts`, via the dev-only "Load sample data" button in Settings:
  the congregation's 30 territories in four groups: Congregation (CONG, 3), Group 1 (G1,
  10), Group 2 (G2, 10) and Pioneers (PNRS, 7). With today = 2026-12-14: round 1, 9 covered
  this SY, 5 assigned, 16 not started, 8 never worked. It goes through the repositories, so it obeys every rule. It
  isn't in production builds.
- **Tests:** `fake-indexeddb/auto` is loaded in `src/__tests__/setup.ts`. Give each test its own
  `new TerritoryDB('test-<uuid>')` and delete it afterwards. Tests outside `src/db` use
  `openIsolatedDb('test-<uuid>')` from `@/db` (repos, `seed()`, `destroy()`) and mock `repos`
  with it (see `src/__tests__/isolatedRepos.ts`).

## Models

As defined in `src/types/models.ts` (`Group`, `Territory`, `TerritoryMap`, `Coverage`).
IDs are UUID strings (`crypto.randomUUID()`). Dates are ISO `YYYY-MM-DD` strings.

- `Group.short_name`: shown in table cells, filter pills, chips and phone cards. The full
  `group_name` shows in forms, Settings group cards, the territory Details card and the S-13
  "Assigned to" slot.
- `Territory.archived_at`: ISO date or null (see Archive below).

## Rules

- A territory has at most one open coverage (no `date_completed`).
- `date_completed` can't be earlier than `date_assigned`.
- `date_assigned` CAN be in the future (planning ahead: a campaign, a weekend). Only
  `date_completed` can't be later than today (`FUTURE_DATE`: "Completion date can't be in the
  future."). So a scheduled assignment can't be completed before its start date.
- **Scheduled:** a future-dated open assignment still counts as **Assigned**: it reserves the
  territory and leaves Assign next. It shows a "Scheduled" chip (lavender outline,
  `UiChip variant="scheduled"`, "Starts Dec 20, 2026 · in 6 days") and no days out. "Days out"
  counts from the start date, only once it has arrived (`TerritoryRow.daysOut` is null and
  `scheduledStart` / `startsIn` are set until then).
- An archived territory can't be assigned, or have a record reopened (`TERRITORY_ARCHIVED`).
  Its history can still be edited and past completions added.
- Status is only **Available** or **Assigned**. There is no Overdue status.
- **Started, not completed** (`Coverage.started_not_completed`): work began but the group
  hasn't finished. Only open coverage can have it: the repository stores false for any
  completed row, so completing clears it (and a backup's flag on a completed row is dropped).
  Set with "Mark started, not completed" (Coverage → Out now rows, phones "Started"; the
  territory detail's assigned banner, which can also clear it; started assignments only, not
  scheduled ones) or the toggle in Edit record; `useCoverageStore().setStarted` toasts with
  Undo. Shown as a salmon chip (`UiChip variant="started"`, `bg-started`, dark text):
  "Started, not completed", "Not completed" where space is short, wherever the open status
  shows (OpenChip, Territories list, detail, dashboard tables).
- "Last date completed" is computed from coverage history and never stored.
- **Rounds** (`src/domain/rounds.ts`): the goal is to cover every territory, then go around
  again. `completionsThisSY` = completions in the current SY per territory;
  `currentRound = 1 + min(completionsThisSY)` over active territories; round progress =
  active territories with `completionsThisSY >= currentRound` ÷ active territories. The
  "Not covered this round" filter is `completionsThisSY < currentRound`.
- **Archive vs delete:** archiving hides a territory from the list (by default), the
  dashboard, assign lists and round stats, and keeps its history; it's blocked while the
  territory has open coverage. Restore brings it back. Delete is permanent (coverage and
  maps too) and asks you to type the territory code.
- The service year is always Sep 1 – Aug 31 (not configurable) and is named by its ending
  year (Sep 2026 – Aug 2027 = SY 2027). Use `serviceYearOf` / `serviceYearRange` in
  `src/utils/dates.ts`.

## Coverage page and undo

- `/coverage` (also the phone's Coverage tab), tabs kept in `?tab=`:
  - **Assign next** (default): `assignNextOrder(rows)` (`src/domain/coverageLists.ts`): active,
    available territories with `completionsThisSY < currentRound`; never worked first by code,
    then the oldest last completion.
  - **Out now** (`tab=out`): open assignments, longest out first, each with Complete.
  - **This service year** (`tab=year`, `&group=` filter): every record counting toward the
    current SY (completed date, else assigned date), newest first; selecting one opens Edit.
  - Desktop sidebar: round wave card and the three longest out.
- Coverage sheets (`src/features/coverage/`, hosted by `CoverageSheets`): Assign (own group
  preselected, "N out" per group), Complete (not before the date assigned), Edit record
  (group, dates; clear the completed date to reopen; delete), Add past completion (group
  optional: none means the territory's own group). Dates use `UiDatePicker`: "Date assigned"
  (Assign, Edit record) has `quickPicks="assign"` and no max, and under it the Scheduled chip
  and "Starts Dec 20, 2026 · in 6 days" for a future date (`AssignedDateHint`); "Date
  completed" has `quickPicks="complete"`, `max` = today and, with an assigned date, `min` =
  `rangeStart` = date assigned ("Out since Oct 4, 2026"). Date errors show under the field,
  others as toasts. Complete on a scheduled assignment explains it can't be completed yet.
- Entry points: territory detail (Assign to a group / Mark completed, assigned banner,
  history edit buttons, Add a past completion), Territories list row pills (Assign black,
  Complete outline), and the Coverage page.
- **Undo:** `useCoverageStore` (`src/stores/coverage.ts`) shows a success toast with Undo for
  6 seconds after assign, complete and remove. Undo reverses exactly that change: assign →
  remove the record; complete → clear `date_completed`; remove → `coverage.restore` the
  record. If the undo breaks a rule by then, it shows an error toast.

## Backup and restore

- **File** (`src/backup/format.ts`): `tsa-backup-YYYY-MM-DD.json` (local date):
  `{ app: 'tsa', schemaVersion, exportedAt (ISO datetime), counts: { groups,
  territories, coverage, maps }, data: { groups, territories, coverage, territoryMaps,
  settings } }`. Map blobs are `{ name, type, base64 }` (or null), so one file is complete.
  `exportBackup()` and `importBackup()` go through `repos.backup`; `parseBackup(text)` is pure
  and checked by hand (no schema library).
- **parseBackup** throws `BackupError` with a message for people: not a backup; newer
  `schemaVersion` ("Update the app first"); damaged or missing fields (named), duplicate ids
  or codes; a record pointing to a missing territory or group; more than one open coverage
  for a territory; map layers without exactly one boundary per territory. Version 1 files are
  upgraded like the Dexie v2 migration, versions 1–3 (one map per territory) like v4, and
  versions 1–4 like v5 (`started_not_completed` false; from v5 on it is required). Unknown settings
  keys are dropped. Backups from before the rename (`app: 'territory-coverage'`,
  `LEGACY_BACKUP_APPS`) are still accepted.
- **Saving** (`src/backup/save.ts`): `showSaveFilePicker` when available (desktop
  Chrome/Edge; opened before the export so the tap still counts), else on phones (coarse
  pointer) the share sheet when it can share files, else a download. Success sets
  `lastBackupAt` and toasts "Backup saved · 30 territories, 31 coverage records"; cancelling
  changes nothing.
- **Restore** (Settings → Backup): pick a `.json`, then a preview sheet (backup date and
  counts next to the current counts, "This replaces all current data.", type `REPLACE`).
  `replaceAll` saves the safety snapshot (table `snapshots`, id `latest`, only one kept, Blobs
  stored as they are) and replaces every table in one transaction. Then the stores reload and
  a toast "Restored backup from Dec 11, 2026" offers Undo (= restore the snapshot). Settings
  shows "Restore previous data (before Dec 14, 2026 restore)" while a snapshot exists.
  `lastBackupAt` after a restore is the backup file's `exportedAt`.
- **Store:** `useBackupStore` (`src/stores/backup.ts`): backUpNow, readFile, restore,
  restorePrevious, snapshot, the banner flag.
- **Reminders:** the header backup button runs Back up now (purple dot when the last backup
  is more than 7 days old or never). `BackupBanner` (top of Dashboard and Territories): when
  there was never a backup and there is at least one territory, a lavender banner with Back up
  and dismiss; dismissed for the browser session (`sessionStorage`).

## Goal

Cover every territory each service year. The dashboard shows:

- service year progress (overall and per group),
- territories not yet covered (never worked first, then longest since last completion),
- current assignments.

## Dashboard

- **View model** `buildDashboard(rows, coverages, groups, todayISO, sy)` in
  `src/domain/dashboard.ts` (pure): round (done, total, percent); pace (round 1 only:
  elapsed = days since Sep 1 ÷ days in the SY, expected = elapsed × active; `on` if covered ≥
  expected, `slightly` if ≥ 0.8 × expected, else `behind`; round 2+ is "Round 1 complete");
  12 months Sep–Aug (assigned by `date_assigned`, completed by `date_completed`, months
  after the current one are `future`); pace line = active ÷ 12; mix (covered this round /
  assigned / not started); per group done, total, out now (started only), percent; never
  worked (total, waiting, out); Assign next (first 8 + total); Out now (longest first, then
  scheduled soonest; the average leaves scheduled out). A past SY is final: round, months,
  mix and groups only, over that year's territories (`territoriesActiveIn`; the page passes
  every row, archived included; the current SY counts today's non-archived ones). `serviceYearsWithData` lists the SYs to offer; `chartScale` gives the
  Y axis.
- **Page** (`src/features/dashboard/`): `?sy=` and `?group=` in the URL; the group filter
  rebuilds everything from that group's territories. Desktop: round + pace, `ActivityChart`
  (CSS bars, pace line, tooltip on hover/focus, `sr-only` table), `MixStrip`, `GroupsGrid`
  (wave card + group cards + Never worked, spans fill whole rows), `DashboardTables`. Phones:
  `PhoneDashboard`. No territories: `WelcomeCard`. Charts are plain CSS/SVG, no library.

## Maps

- **Layers** (`TerritoryMapLayer`, table `territoryMaps`): `id, territory_id, name, kind
  ('boundary' | 'detail'), blob (GeoJSON FeatureCollection, WGS84, features with their
  properties), bbox, feature_count, geometry_types[] ('polygon' | 'line' | 'point'), sort,
  updated_at, source_blob?, source_name?`. A territory with a map has exactly one `boundary` layer
  (polygons only, sort 0) and any number of `detail` layers (houses, roads…, any geometry).
  Uploading again replaces all of its layers (no adding single layers). Deleting a territory
  deletes its layers.
- **Editing source:** an uploaded mapshaper snapshot (`.msx`) is kept on the boundary layer
  (`source_blob`, `source_name`; optional fields, no Dexie version or backup `schemaVersion`
  change; in backups as `{ name, type, base64 }` or null). `replaceLayers(id, layers, source)`;
  any other upload clears it, so it never goes out of date.
- **Import** (`importMapFiles` in `src/maps/importMap.ts`, `useMapsStore().read`): one or more
  `.geojson`/`.json` files (one layer each); a `.zip` of them (folders allowed; unzipped with
  fflate, no mapshaper needed); a Shapefile `.zip` or `.shp` + `.dbf` (+ `.prj`, `.cpg`) and
  `.topojson` via mapshaper's browser build (loaded on demand, `-proj wgs84 -o format=geojson
  geojson-type=FeatureCollection`, one output per layer). A `.msx` snapshot (on its own; in bulk
  import each is its own upload) goes through mapshaper the same way: one layer per snapshot
  layer, named after it, attributes kept; `ImportedMap.source` holds the file. Under 20 MB in all; coordinates in
  lon/lat (else "no projection info" / "not longitude/latitude"); polygons somewhere. Empty
  and non-GeoJSON files are skipped with a note. Layer names come from file names without the
  code prefix and extension ("AJEJD - Main Road.json" → "Main Road", code AJEJD; commas
  removed; duplicates numbered).
- **Boundary detection** (`detectBoundary` in `src/maps/layers.ts`): a polygon layer named
  boundary/boundery/boundry/border/outline/limits; else the only polygon layer; else the polygon
  layer with the largest total area if it's a single polygon; else the user picks. A single
  file holding polygons with lines/points: its largest polygon becomes the "Boundary" layer.
- **Preview** (`MapImportSheet`) before saving: mini map, layers with type and count ("Houses ·
  62 polygons"), a radio for the boundary (polygon layers only), the territory, and a warning
  when the file's code differs ("File says AJEJD, territory is ALEJD"; saving is allowed).
  Saved toast: "Map saved · 5 layers".
- **Bulk import** (Territories "Import maps", `BulkImportSheet`, `src/maps/matchTerritory.ts`):
  each zip is one upload; loose files group by code prefix (or by name). Matched by code: exact,
  else a close miss (≤ 2 edits, a swap counts as one) suggested, else a territory picker. Save
  each or "Save all" → "Maps saved for N territories".
- **Viewer** (`src/maps/MapCanvas.vue`, d3-geo `geoMercator().fitExtent` on the boundary, offline
  SVG): polygons are rewound for d3 (outer rings clockwise, `rewindGeometry`; GeoJSON's
  counter-clockwise rings would otherwise mean "the whole globe"). Boundary: pink→purple fill at
  25% (lighter than the canvas 55%, so detail layers read clearly), 3.5px ink outline, dark
  "CODE / group · status" label. Detail layers use their simplestyle
  properties (`fill`, `fill-opacity`, `stroke`, `stroke-width`, `stroke-opacity`; hex colours only,
  numbers may be strings) or defaults: grey polygons, ink lines, 3px dots. +/−, Reset, mouse
  wheel (up zooms in, down zooms out, around the pointer; fully out the page scrolls), Full
  screen (the map fills the window, teleported to the body; not browser full-screen; the
  button or Escape exits, before any sheet underneath sees Escape), drag, two-finger pinch
  (zooms around the fingers and pans with them; one finger left keeps panning),
  double-tap (pointer events). Detail card: "5 layers · 62 houses" (a House/Houses layer counts
  its features), layer chips to toggle details (boundary always on), Replace map, Delete map,
  Edit in mapshaper (desktop; opens the `.msx` source when there is one, history included, else
  every layer). Hint: "Done editing? In mapshaper choose Export → Snapshot file (.msx), then
  upload it here with Replace map."
- **Nearby territories** (detail map, Phase 7.2; `findNearby` in `src/maps/nearby.ts`, pure):
  boundary layers only, archived territories left out. Candidates: bbox meets the target's
  bbox grown 25% per side (`PREFILTER_GROW`). **Adjacent** = the boundaries touch or come
  within **50 m** (`ADJACENT_METERS`), by segment-to-segment distance in a local
  equirectangular projection (meters) centred on the target; one inside the other is 0.
  **In view** = bbox meets the target's bbox grown 100% per side. `useMapsStore().nearby(id)`
  caches every boundary and each territory's answer; any boundary change (save, delete, the
  territories' `mapIds` reloading after a restore or sample data) clears both.
  - Drawing: neighbours under the target (target and its details always on top), boundary
    only: 1.2px `hatch` (#8F8F89) outline; faint status fill (`mapStatus`): covered ink at
    14%, assigned and scheduled lavender at 50%, not started a light hatch (`faint` lines on
    `hatch-bg`), never worked the light hatch + dashed outline; the code in `map-label`
    (#5E625E) 13px semibold at `labelPoint` (centroid, else the widest inside span), left out
    where it would cover the target's card label. Hover (mouse) or a highlighted chip: ink
    outline 2.5px. Default fit: the target plus 30% on each side (`fitPadding`); neighbours
    don't move the fit.
  - Map buttons top right: **Nearby on/off** (black when on; default on, remembered on the
    device in `localStorage` `tsa.map.nearby`) and **Fit to CODE** (resets the view). Tapping
    a neighbour opens the map card (`MapTerritoryCard`, shared with the coverage map: code,
    name, group · status, Assign/Complete, Open details).
  - **Nearby chips** under the map: "Nearby", then a chip per adjacent territory with a map,
    not started / never worked first, then assigned (scheduled too), then covered, by code;
    code + status text ("covered", "not started", …). Covered chips black, others `pill` with
    a 1px `ring`. They link to the territory and highlight it on the map on hover or focus.
    None: "No adjacent territories found." They show whether Nearby is on or off.
  - **Assign sheet:** under the header, "Nearby and not started: STRTA, LONDR" (adjacent, not
    started or never worked) with "See the coverage map" (`/territories?view=map`).
- **Coverage map** (Territories `?view=map`, `CoverageMap.vue`, boundary layers only, status from
  `src/domain/mapStatus.ts`): covered this round = ink at 85% with a white code; assigned =
  lavender→purple gradient; scheduled = purple outline only; not started = hatch `<pattern>`;
  never worked = hatch + dashed outline. Tap → card with Assign/Complete and Open details;
  legend; the group filter applies; "No map yet: …" lists the rest with upload links.
- **Routes** (`sw.ts` → `serveMapFile`, from IndexedDB, archived territories included, else 404):
  `/maps/<territoryId>.geojson` and `/maps/code/<CODE>.geojson` (boundary layer);
  `/maps/code/<CODE>/<layer>.geojson` (one layer by name; code and name ignore case);
  `/maps/code/<CODE>/source.msx` (the snapshot, else 404). Editor links come from
  `mapshaperEditorUrl` (`src/maps/editorUrl.ts`): mapshaper's `?files=` only fetches full
  `http(s)://` URLs (anything else becomes `/data/<entry>`), so each path gets the page origin.
  "Open all maps" lists every boundary by code. Saving back: export a snapshot (.msx) in
  mapshaper, then Replace map (replaces all layers). The routes need the service worker. It
  runs in `npm run dev` too (`devOptions.enabled`, a module worker: Chromium), with only the
  `/maps/` route; precaching, the mapshaper cache and the SPA fallback are build-only
  (`import.meta.env.PROD` in `sw.ts`).
- **mapshaper copy:** `scripts/copy-mapshaper.mjs` (run by `predev` / `prebuild`) copies
  `node_modules/mapshaper/www` + LICENSE (MPL-2.0) to `public/mapshaper/` (git-ignored).
- **Precache:** the mapshaper editor core and fonts (18 files, 8.41 MiB, 2.48 MiB gzipped;
  agreed in phase 7) are precached (`globPatterns` / `globIgnores` in `vite.config.ts`); its other
  files are cached by `sw.ts` the first time they're fetched.
- **Tests:** Node's `mapshaper` stands in for the browser build; fixtures in
  `tests/fixtures/maps/` (`AJEJD - .zip` is a trimmed copy of a real 5-layer export, "Boundery"
  spelling kept). Tests use Node's `Blob`/`File` (see `src/__tests__/setup.ts`).

## Reports

S-13 Territory Assignment Record (`/reports`, canvas "Desktop · S-13 report"). The printed
form copies the official S-13-E 1/22, and so does the artboard's form.

- **Which territories** (`territoriesActiveIn(sy, territories, coverages)`,
  `src/domain/serviceYear.ts`, shared with the dashboard's past SY): not archived, archived on
  or after Sep 1 of that SY, or with any coverage in it.
- **Which records** (`coverageInServiceYear`): a record belongs to an SY when its date
  assigned or date completed falls inside it, or it was still open during it (BONIF assigned
  Aug 22, 2026, completed Sep 19, 2026 is on SY 2026 and SY 2027).
- **Builder** `buildS13(sy, territories, coverages, groups, { groupId })` (`src/domain/s13.ts`,
  pure): one row per territory by code; "Last date completed*" = the latest completion before
  Sep 1 of the SY (past completions count), else blank; slots = the SY's records with a date
  assigned (past-completion rows never fill slots), by date assigned, 4 per row: the group's full
  name, date assigned, date completed, dates as MM-DD-YY (`s13Date`: "08-22-26"; blank while
  open, and for a scheduled one). Last date completed is MM-DD-YY too.
  More than 4 → continuation rows right below (muted "↳", no last date). Pages of 20 rows
  (continuation rows count); a territory's rows stay on one page; leftover rows and the last
  page are filled with blank form rows. `groupId` = that group's own territories.
- **Page** (`src/features/reports/`): `?sy=` / `?group=` in the URL; black pill Service year
  (current + `serviceYearsWithData`) and Group selects, Letter / A4 toggle (setting
  `paperSize`), purple Print / Save PDF (`window.print()`); chips "30 territories · 2 pages ·
  open assignments…"; each page shown as paper scaled to the column (max 940px). Phones: "The
  S-13 is best printed from a desktop" with Print anyway, no preview.
- **Form** (`S13Page`, like S-13-E 1/22): centred bold "TERRITORY ASSIGNMENT RECORD"; bold
  "Service Year:" with the year on an underline; each territory is two lines: Terr. no. and
  Last date completed* span both (centred), each slot has "Assigned to" (group, centred) over
  its Date assigned | Date completed; grey (`form-head`) "Assigned to" / date headers; black
  rules, thick (1.8pt) around the table, each territory and each slot, thin (0.6pt) inside;
  Arial (Helvetica / Liberation Sans) 10pt, codes and headers 9pt. Under the table the
  footnote, then "S-13-E 1/22" left and a small "Page 1 of 2" right.
- **Print:** the form at real size (mm/pt): `@page` (added by ReportsPage while open) portrait,
  12mm margins; a territory's row (two lines) is 10.3mm on Letter, 11.1mm on A4, so 20 fill the
  page. A copy of the pages is teleported to the body as `.s13-print`; print CSS in `main.css`
  hides everything else, one page per sheet (`break-after: page`).
- **As of** tab (`?tab=asof&date=YYYY-MM-DD`, today when left out; canvas "Print · S-13 as of
  (Letter landscape)"), for the body of elders: `buildS13AsOf(asOfISO, { territories,
  coverages, groups })` (`src/domain/s13AsOf.ts`, pure), for the SY containing the date:
  - one row per `territoriesActiveIn` territory by code; `lastCompletedBeforeSY` as on the S-13;
    `latest` = the latest record with a date assigned in that SY (`coverageInServiceYear`)
    assigned on or before the date (group's full name, dates; the completed date only if on or
    before the date);
  - status `completed` (completed by the date), `started_not_completed` (open then, flagged
    now), `in_progress` (open then), `none` (nothing assigned yet this SY); counts per status;
    covered % = covered this round as of the date (rounds from completions Sep 1 – date) ÷ rows;
  - pages of up to 36 territories, each in 3 blocks side by side of ⌈n/3⌉ rows.
- **As-of page** (`AsOfPage`, geometry in `asOfLayout.ts`, CSS px at 96 dpi): controls As of
  (UiDatePicker, max today), Congregation (setting, saved on change) and the paper toggle;
  header "<CONGREGATION>" and "Territory Assignment Record · status as of Dec 14, 2026",
  "Service Year:" on an underline; count chips in the status colors and "30 territories · 37%
  covered"; each row filled with its status color (completed `report-done`, in progress
  `report-progress`, started not completed `started`, none white); dates MM-DD-YY; open
  assignments leave Date completed blank (no remarks in the table); footer note and "Prepared
  with TSA" (plus "Page 1 of 2" with more pages). Arial. A row is 46px, less when a block has
  11–12 rows. Printed **landscape**, `@page` margin 0 (the page has its own padding), Letter or
  A4: one page for up to 36 territories.
- **Phones (as of):** the report scaled to the width and **Share**: TSA draws each page on a
  canvas itself (`drawAsOf.ts`, same geometry, colors from the CSS variables; no library) and
  shares the PNGs (`s13-as-of-2026-12-14.png`) through the share sheet, else downloads them.
  The PNGs are made ahead so the tap opens the share sheet straight away.

## UI

- Mobile-first responsive. Top bar on desktop (`md` and up), floating tab bar on phones.
- Tables become cards below `md`.
- Tap targets at least 44px; respect safe-area insets.
- Check at 375px and 1280px.
- Plain Tailwind, no UI library. Shared parts live in `src/components/ui/`.

## Design tokens

Design reference: Territory Coverage UI canvas
(https://claude.ai/artifact/Sh7WAhFf4VSHxBiA8MAfvy). All styling comes from it. Before
building or restyling a screen, read the matching artboard (the canvas changes, so read the
live version) and copy its layout and sizes, mapped to the tokens below.

Tokens are Tailwind v4 `@theme` variables and `@utility` classes in `src/assets/main.css`.
Use the token classes (`bg-brand`, `text-muted`, `rounded-card` …), never raw hex values or
Tailwind's default palette in components.

| Token / utility                | Value                                                                   | Use                                         |
| ------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------- |
| `ink`                          | `#151515`                                                               | text, Covered, active nav, dark buttons     |
| `muted`                        | `#6E6E68`                                                               | secondary text                              |
| `line`                         | `#E6E4DE`                                                               | table header rules                          |
| `line-soft`                    | `#EEEDE8`                                                               | table row rules                             |
| `ring`                         | `#D9D7D0`                                                               | Available chip ring, title-row rule         |
| `bg-canvas` (utility)          | gradient `#F6F5F2` → `#ECEBE7`                                          | page background                             |
| `card`                         | `#F9F8F5`                                                               | cards, list rows                            |
| `pill`                         | `#FBFAF8`                                                               | nav pills, logo circle, round light buttons |
| `brand`                        | `#8B4FC4` (hover `brand-dark` `#763CAE`)                                | primary actions, white text                 |
| `lavender` / `lavender-ink`    | `#EFE6F8` / `#5E2C8E`                                                   | Assigned chip, SY chip, "71 days" chips     |
| `accent`                       | `#A26BD6`                                                               | backup reminder dot, gradient ends          |
| `bg-accent-gradient` (utility) | `#EFE6F8` → `#A26BD6`                                                   | Assigned progress bars                      |
| `bg-chart-gradient` (utility)  | `#F0A6CB` → `#A26BD6` (top → bottom)                                    | chart bars                                  |
| `wave-from` / `wave-to`        | `#A9407E` → `#2A2230`                                                   | SVG wave on a `ink` wave card               |
| `hatch` (utility)              | `repeating-linear-gradient(-55deg, #8F8F89 0 1px, transparent 1px 6px)` | Not started / never worked                  |
| `shadow-float`                 | `0 8px 24px rgb(30 20 40 / 0.12)`                                       | floating tab bar, toasts, desktop sheet     |
| `danger`                       | `#B42318`                                                               | danger buttons, "replaces all data" box     |
| `ok` / `warn` (pace)           | `#1E7A45` / `#B54708`; on the dark card `ok-soft` `#9FD8B5`, `warn-soft` `#F7C98B`, `danger-soft` `#F5A3A0` | On pace / Slightly behind / Behind |
| `hatch-light` (utility)        | hatch in white at 50%                                                   | Not started on the dark wave card           |
| `select-chevron-light` (utility) | white chevron for black pill `<select>`s                              | dashboard SY and group selectors            |
| `control`                      | `#ECEBE6`                                                               | date picker nav buttons, quick-pick chips   |
| `faint` / `disabled`           | `#B5B3AC` / `#9D9B95`                                                   | days outside the month / outside min-max    |
| `hatch-soft` (utility)         | hatch in `#D3D1CA`                                                      | disabled calendar days                      |
| `hatch-bg` / `map-label`       | `#F4F3EF` / `#5E625E`                                                   | light hatch under nearby territories / their codes (detail map) |
| `form-head`                    | `#D9D9D9`                                                               | S-13 "Assigned to" / date header fill       |
| `started`                      | `#F6CFC2` (dark text)                                                   | Started, not completed chip and as-of row   |
| `report-done` / `report-progress` | `#D7E6D5` / `#FFEFB0`                                                | as-of rows: completed / work in progress    |
| `rounded-popover`              | 22px                                                                    | date picker panel                           |
| `shadow-pop`                   | `0 1px 2px rgb(0 0 0 / 0.05), 0 18px 40px rgb(40 30 50 / 0.14)`         | date picker panel                           |

- **Radius:** `rounded-full` (pills) for buttons, inputs and chips; `rounded-card` (20px) for
  cards; `rounded-panel` (14px) for inner panels.
- **Fonts:** Inter (body, `font-sans`) and Space Grotesk 500/600/700 (`font-display`).
  Headings and big numbers: Space Grotesk 700, tight tracking (-0.03em). Page H1 is 48px on
  desktop, 34px on phones; card titles are Space Grotesk 600, 20–24px. Bundled with
  `@fontsource` and imported in `main.ts` so they work offline. Never use a Google Fonts link.

### Status language (use it everywhere)

- **Covered:** solid black. Chip: black with white text (`UiChip variant="covered"`).
- **Assigned:** lavender. Chip: lavender; progress bars use `bg-accent-gradient`.
- **Not started / never worked:** `hatch`. Never worked is a small hatch square plus text
  (`UiChip variant="never-worked"` / `UiHatch`).
- **Available:** white chip with a 1px `ring` (`UiChip variant="available"`).

### Layout

- **Desktop top bar** (`src/app/AppHeader.vue`, no sidebar): logo circle, the wordmark
  **TSA** followed by "Territory Servant Assistant" (smaller, `muted`) and an "SY 2027" lavender chip on the left; nav links as 44px pills
  on the right (active: black with white text, others `pill`), then a round backup button
  with a purple dot when the last backup is more than 7 days old (or never).
- **Page title row** (`PageHeader`): big H1 left; on the right black pill dropdowns, round
  black 44px icon buttons and the purple primary button; a 1px `ring` rule under the row
  spanning the page. Page padding is 56px on desktop, 16px on phones.
- **Phones:** header with logo, wordmark (TSA only when the full name doesn't fit) and the backup button; a floating pill tab bar
  (`BottomTabs`) 16px from the sides and 24px from the bottom, `pill` background,
  `shadow-float`. The active tab is a black pill with icon and label; the others are
  icon-only with an `aria-label`. Tabs: Dashboard, Territories, Coverage, Settings (the design
  leaves Reports off phones; it stays reachable by URL).
- **Phone sheet** (`UiSheet`): canvas gradient, round `pill` close button top-left, small
  centered title, full-width 56px purple action at the bottom. Desktop: centered `card`
  dialog.
- **Tables:** header 12px medium `muted` with a `line` rule; cells 14px, 12px 16px padding,
  `line-soft` rules; territory code bold. Row actions are 34px pills (Assign: black; Complete:
  outline). Below `md` tables become `card` rows with 18px radius.

### Shared parts

`UiButton` variants: `primary` (purple), `dark` (black), `outline` (1.5px black ring),
`ghost` (`pill` background), `icon` (round 44px black; needs `aria-label`), `danger`
(destructive confirmations only); `size="lg"` is the 56px sheet action and `size="sheet"` is
56px on phones, 44px from `md` up (sheet footers). Also `UiChip` (`size="md"` for title-area
chips), `UiHatch`, `UiSheet`, `UiConfirm` (destructive confirmation), `UiField` (labelled
52px pill input with error/hint), `UiWaveCard` (black card with the wave), `EmptyState`,
`UiDatePicker` (below).

**UiDatePicker** (`src/components/ui/UiDatePicker.vue`, canvas "Component · Date picker"):
`v-model` ISO `string | null`; `label`, `name`, `min`, `max`, `rangeStart` (lavender from it to
the selected day or today), `quickPicks` (`assign`: Today, Tomorrow, this Sat/Sun, next
weekend on a Sunday; `complete`: Today, Yesterday; chips outside min/max are hidden),
`required`, `error`, `placeholder`, slots `hint` and `after`. Trigger: pill with a 1.5px ink
ring, calendar icon, `Dec 20, 2026`, chevron. Panel (`UiCalendar`): `pill`, `rounded-popover`,
`shadow-pop`; round 40px `bg-control` prev/next; the title opens a month/year view; Sunday
first; 40px day circles (today: ink ring, selected: ink, outside the month: `text-faint`,
outside min/max: `hatch-soft` + `text-disabled`, not selectable). From `md` up a popover
(teleported, flips up, Escape / click outside closes, Tab stays inside, a day selects and
closes); below `md` a `UiSheet` with Done. `role="grid"` labelled "December 2026", days
labelled "December 20, 2026"; arrows move by day/week, PageUp/PageDown by month, Home/End to
the week's ends, Enter/Space select. Helpers in `src/utils/calendar.ts`. Nested `UiSheet`s
stack: only the top one handles Escape.

Toasts: `useToast()` (`src/stores/toast.ts`) shows success/error messages in the toast area
(`src/app/ToastArea.vue`, which also holds the PWA update toast). A toast can carry one action
button (`{ label, run }`, such as Undo). Store writes go through
`runWrite` (`src/stores/result.ts`): a `DomainError` becomes a toast with its friendly message
(field errors such as `DUPLICATE_CODE` are shown under the field instead) and the write
returns a `Result`.

## Deploy (GitHub Pages)

- **Site:** a project site, `https://<user>.github.io/tsa/`, built and published by
  `.github/workflows/deploy.yml` on every push to `main` (and by hand: Run workflow). Steps:
  checkout, Node from `.nvmrc`, `npm ci` (install scripts on: mapshaper's optional natives
  use prebuilt binaries), lint, tests, build with `VITE_BASE=/<repo name>/` (`prebuild`
  copies mapshaper), `cp dist/index.html dist/404.html`, upload-pages-artifact, deploy-pages.
  Permissions `pages: write`, `id-token: write`, `contents: read`; concurrency group `pages`.
- **Base path rule:** `base` in `vite.config.ts` comes from `VITE_BASE` (default `/`, so local
  dev is unchanged). Never hard-code a root path for anything the browser fetches or
  navigates to outside the router: use `import.meta.env.BASE_URL` (mapshaper loader
  `loadMapshaper.ts`, `mapshaperEditorUrl`) and, in `sw.ts`, `BASE` from the worker's scope.
  The map routes are app paths (`/maps/...`, `mapFile.ts`): the worker strips the base before
  matching, and `mapshaperEditorUrl` puts origin + base in front. Router links stay as they
  are (`createWebHistory(BASE_URL)`). The manifest's `id`, `start_url` and `scope` are the
  base; icons are relative. On Git Bash set `MSYS_NO_PATHCONV=1` before `VITE_BASE=/tsa/`, or
  it becomes a Windows path.
- **Deep links:** Pages has no rewrites, so unknown paths get `404.html`, a copy of
  `index.html` (status 404, the app still loads). After the first visit the service worker
  answers every navigation with `BASE + 'index.html'`, offline too.
- **Privacy:** the repo is public. No real people's names in code, tests, fixtures or seed
  (overseers are "Overseer A/B", the default congregation "My Congregation"); the map fixtures
  sit in open ocean near 0°, 0°. `index.html` has `robots` noindex, nofollow and
  `public/robots.txt` disallows all. The seed and "Load sample data" (`DevSampleData.vue`,
  loaded only when `import.meta.env.DEV`) are not in production builds: `grep -rl
  "Load sample data\|seedSampleData" dist --exclude-dir=mapshaper` finds nothing.
- **Version:** `__APP_VERSION__` (package.json) and `__BUILD__` (`{ sha, date }`: short git SHA
  and the build's date) via Vite `define`; Settings → About shows "TSA v0.9.0 · build abc1234 ·
  Dec 14, 2026".
- **Check locally:** `VITE_BASE=/tsa/ npm run build`, copy `404.html`, then serve `dist` under
  `/tsa/` (`npm run preview` serves it at the base too).

## PWA updates

`registerType: 'autoUpdate'`: a new service worker installs and activates by itself, but the
page is **never reloaded automatically**. New versions wait for the user to tap **Reload** in
the "Update available" toast (`src/app/UpdateToast.vue`, via `onNeedReload`).

## Dates

Stored as ISO, displayed as Mmm dd, YYYY: `formatDate('2026-12-04')` → `Dec 4, 2026` (fixed
English month abbreviations, no leading zero on the day). "Last completed" in lists uses
`timeAgo(iso, today)` (today, yesterday, N days < 14 days, N weeks < 8 weeks, N months < 24
months, then N years) with the full date as a tooltip. `today()` is the app's "today".

**Dates are picked with UiDatePicker only; never use native date inputs.**

## Layout

```
src/
  app/            App.vue, router, layout components
  features/       dashboard, territories, coverage, reports, settings
  backup/         backup file format (export, parse, import) and saving the file
  db/             Dexie + repositories
  stores/         Pinia stores
  types/          domain types
  utils/          pure helpers (dates, service year)
  components/ui/  shared UI (UiButton, UiChip, UiSheet, EmptyState)
  domain/         pure rules (coverageRules) and DomainError
  maps/           map import (mapshaper), GeoJSON helpers, d3-geo viewer
  sw.ts           service worker
```

## Workflow

- One phase at a time; don't build ahead.
- Tests for logic (Vitest, `src/**/__tests__/*.spec.ts`).
- One git commit per phase.
- Before committing: `npm run build`, `npm run test:unit -- --run`, `npm run lint`.
- Run tests through `npm run test:unit`, not `npx vitest`: it starts Vitest via
  `scripts/vitest.mjs`, which uppercases the Windows drive letter. Started from a lowercase
  `d:\…` path, Vitest loads twice and every suite fails with "Cannot read properties of
  undefined (reading 'config')".

## Decisions

- **Ask first, and wait for the answer,** before:
  - changing the data model, Dexie schema or a migration
  - adding, removing or upgrading a dependency
  - changing a rule in this file (coverage rules, service year, statuses, S-13 layout)
  - leaving out something the prompt asked for, or adding a feature it didn't
  - doing anything that deletes or rewrites saved data
  - moving away from the design canvas in layout, navigation or the status language
  - changing the architecture (folders, the repository layer, store structure)
- When asking, give the options with a recommendation and one line on the trade-off for each.
  Then stop and wait.
- **Decide alone** on small things: names inside a file, an extra helper, wording tweaks, test
  structure, small styling details. List them at the end under "Decisions I made".
- If unsure whether something counts as important, ask.
- Commit automatically at the end of each prompt once build, lint and tests pass. Never leave
  changes uncommitted between prompts.
