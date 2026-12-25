const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { ignores: ['android/*', 'ios/*', 'dist/*', '.expo/*', 'src/api/schema.d.ts'] },
  { rules: { 'no-console': 'error' } },
  {
    files: ['**/*.test.js', 'jest.setup.js'],
    languageOptions: { globals: { jest: 'readonly', test: 'readonly', expect: 'readonly' } },
  },
  { files: ['**/*.ts', '**/*.tsx'], rules: { '@typescript-eslint/no-explicit-any': 'error' } },
]);
