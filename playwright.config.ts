import { defineConfig } from '@playwright/test';
import game from './game.config.json' with { type: 'json' };

// Smoke test of the production build, served under a sub-path by tools/serve.mjs.
// Browsers come from Playwright's own cache (~/Library/Caches/ms-playwright), not from nix.
const PORT = game.testPort;

const SIZES = [
  { name: '375x549', width: 375, height: 549, dpr: 2 },
  { name: '402x714', width: 402, height: 714, dpr: 3 },
  { name: '440x796', width: 440, height: 796, dpr: 3 },
] as const;

export default defineConfig({
  testDir: 'e2e',
  outputDir: '.scratch/test-results',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  workers: 4,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}${game.publicBase}`,
    trace: 'retain-on-failure',
  },
  projects: (['webkit', 'chromium'] as const).flatMap((browserName) =>
    SIZES.map((s) => ({
      name: `${browserName}-${s.name}`,
      use: {
        browserName,
        viewport: { width: s.width, height: s.height },
        deviceScaleFactor: s.dpr,
        hasTouch: true,
        isMobile: true,
        launchOptions: browserName === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] } : {},
      },
    })),
  ),
  webServer: {
    command: `node tools/serve.mjs ${PORT} dist ${game.publicBase}`,
    url: `http://127.0.0.1:${PORT}${game.publicBase}`,
    reuseExistingServer: false,
    stdout: 'ignore',
  },
});
