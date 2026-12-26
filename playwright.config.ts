import { defineConfig, devices } from '@playwright/test';
import { delimiter, join } from 'node:path';

// Uses a preinstalled Chromium when CHROMIUM_PATH is set (CI images without downloads).
const executablePath = process.env.CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npx vite preview --port 4173 --strictPort',
      port: 4173,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'npx vite --port 5174 --strictPort',
      port: 5174,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { PATH: `${join(import.meta.dirname, 'tests/fixtures/link-import/bin')}${delimiter}${process.env.PATH}` },
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          executablePath,
          args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'],
        },
      },
    },
  ],
});
