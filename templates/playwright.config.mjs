import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
const root=process.env.WEBCRAFT_PROJECT;
export default defineConfig({
  testDir:'.',testMatch:'visual.spec.mjs',workers:1,retries:0,timeout:45000,
  reporter:'list',outputDir:resolve(root,'.webcraft/test-results'),
  snapshotPathTemplate:resolve(root,'tests/webcraft/baselines/{arg}{ext}'),
  use:{browserName:'chromium',headless:true,serviceWorkers:'block',deviceScaleFactor:1,locale:'ru-RU',timezoneId:'UTC',colorScheme:'light',reducedMotion:'reduce',trace:'retain-on-failure'},
});
