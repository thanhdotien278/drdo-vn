import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

process.env.NO_PROXY = 'localhost,127.0.0.1';
process.env.no_proxy = 'localhost,127.0.0.1';

const chromeChannel =
  !process.env.CI && fs.existsSync('/Applications/Google Chrome.app') ? 'chrome' : undefined;

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5184';
const e2eMongoUri = process.env.MONGODB_E2E_URI ?? 'mongodb://127.0.0.1:27017/drdo_e2e';

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    channel: chromeChannel,
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 375, height: 812 },
      },
    },
  ],
  webServer: process.env.E2E_NO_SERVER
    ? undefined
    : [
        {
          command: `PORT=4016 NODE_ENV=test MONGODB_URI=${e2eMongoUri} CORS_ORIGIN=http://localhost:5184 npm exec -w @drdo/api -- tsx src/server.ts`,
          url: 'http://localhost:4016/health',
          reuseExistingServer: false,
          timeout: 60_000,
        },
        {
          command: 'VITE_API_TARGET=http://localhost:4016 npm run dev -w @drdo/web -- --port 5184',
          url: 'http://localhost:5184',
          reuseExistingServer: false,
          timeout: 60_000,
        },
      ],
});
