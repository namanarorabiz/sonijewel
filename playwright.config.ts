import { defineConfig } from '@playwright/test'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
if (existsSync('.dev.vars')) process.loadEnvFile('.dev.vars')
const port = Number(process.env.SONI_TEST_PORT ?? 3001)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('Invalid test port')
const baseURL = process.env.SONI_TEST_URL ?? 'http://127.0.0.1:' + port
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(baseURL).hostname))
  throw new Error('Reset tests require an isolated loopback demonstration')
process.env.SONI_TEST_URL = baseURL
const external = Boolean(process.env.SONI_TEST_EXISTING)
const state = external ? '' : mkdtempSync(join(tmpdir(), 'soni-playwright-'))
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 90000,
  use: {
    baseURL,
    actionTimeout: 15000,
    browserName: 'chromium',
    launchOptions: process.env.SONI_CHROMIUM
      ? { executablePath: process.env.SONI_CHROMIUM }
      : undefined,
    screenshot: 'only-on-failure',
  },
  webServer: external
    ? undefined
    : {
        command: `npm run db:local -- --persist-to "${state}" && npm run dev -- --ip 127.0.0.1 --port ${port} --persist-to "${state}"`,
        url: baseURL + '/api/environment',
        reuseExistingServer: false,
        timeout: 90000,
      },
})
