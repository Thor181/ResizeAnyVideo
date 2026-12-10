// Браузер для тестов лежит в node_modules (npm run test:e2e:install), а не в профиле пользователя.
process.env.PLAYWRIGHT_BROWSERS_PATH = '0';

module.exports = { testDir: __dirname, timeout: 30000, workers: 2, reporter: 'list', outputDir: '../../test-results' };
