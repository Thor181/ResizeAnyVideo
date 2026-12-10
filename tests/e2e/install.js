// Ставит Chromium для e2e-тестов внутрь node_modules.
const { spawnSync } = require('node:child_process');

const { status } = spawnSync('npx playwright install chromium --no-shell', {
  shell: true, stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: '0' },
});
process.exit(status ?? 1);
