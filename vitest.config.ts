import { mergeConfig, defineConfig, configDefaults } from 'vitest/config'
import viteConfig from './vite.config.ts'

// Run the tests with `npm run test:unit`: it goes through `scripts/vitest.mjs`, which fixes
// the drive-letter case on Windows (a lowercase `d:\…` start loads two copies of Vitest and
// every suite fails with "Cannot read properties of undefined (reading 'config')").
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      exclude: [...configDefaults.exclude, 'e2e/**'],
      setupFiles: ['./src/__tests__/setup.ts'],
    },
  }),
)
