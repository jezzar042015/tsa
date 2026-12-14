// Starts Vitest with an uppercase drive letter on Windows.
//
// The same folder can be reached as `d:\…` or `D:\…`, and Node treats the two spellings as
// different modules. Started from a lowercase path, Vitest's workers load its runner as
// `d:\…` while test files import Vitest as `D:\…` (Vitest uppercases its root). Two copies
// of Vitest then exist and every suite fails with "Cannot read properties of undefined
// (reading 'config')" / "Vitest failed to find the runner". Arguments are passed through.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const upperDrive = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase())

process.chdir(upperDrive(process.cwd()))
const entry = upperDrive(resolve('node_modules/vitest/vitest.mjs'))
process.argv[1] = entry
await import(pathToFileURL(entry).href)
