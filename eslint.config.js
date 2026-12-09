// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'push-server/node_modules/*'],
  },
  // File chạy bằng Node (cấu hình Expo, push-server): có __dirname, require, process
  {
    files: ['app.config.js', 'push-server/**/*.js'],
    languageOptions: {
      globals: { __dirname: 'readonly', __filename: 'readonly', require: 'readonly', module: 'writable', process: 'readonly' },
    },
  },
]);
