// Copies mapshaper's web app (node_modules/mapshaper/www) and its MPL-2.0 LICENSE into
// public/mapshaper/, where the app opens it for editing and loads its browser build for
// converting uploads. Runs before `dev` and `build`; public/mapshaper/ is git-ignored.
// Skips the copy when the installed version is already there.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkgDir = join(root, 'node_modules', 'mapshaper')
const target = join(root, 'public', 'mapshaper')
const stamp = join(target, '.version')

const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))

if (existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === version) {
  console.log(`mapshaper ${version} already in public/mapshaper`)
  process.exit(0)
}

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
// The hosted site's extras aren't needed offline.
const skip = new Set(['CNAME', '.nojekyll'])
cpSync(join(pkgDir, 'www'), target, {
  recursive: true,
  filter: (src) => !skip.has(src.split(/[\\/]/).pop() ?? ''),
})
cpSync(join(pkgDir, 'LICENSE'), join(target, 'LICENSE'))
writeFileSync(stamp, `${version}\n`)
console.log(`Copied mapshaper ${version} to public/mapshaper`)
