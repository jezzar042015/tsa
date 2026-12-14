# TSA — Territory Servant Assistant

Browser-only app for tracking field service territory coverage. Installable PWA; an
Electron wrapper comes later. See `CLAUDE.md` for the rules and conventions.

## Scripts

| Command                      | What it does                                      |
| ---------------------------- | ------------------------------------------------- |
| `npm run dev`                | Dev server (service worker: only `/maps/` routes) |
| `npm run build`              | Type-check and production build                   |
| `npm run preview`            | Serve the build; use this to test install/offline |
| `npm run test:unit`          | Vitest (watch mode in a terminal)                 |
| `npm run test:unit -- --run` | Vitest, single run                                |
| `npm run lint`               | oxlint + ESLint (with `--fix`)                    |
| `npm run format`             | Prettier on `src/`                                |

Requires Node `^22.18.0 || >=24.12.0`.
