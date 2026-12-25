import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

const typedFiles = ['server/src/**/*.ts', 'server/tests/**/*.ts', 'client/src/**/*.{ts,tsx}', 'client/*.config.ts'];
export default [
  { ignores: ['**/dist/**', '**/node_modules/**', 'client/src/style.css'] },
  js.configs.recommended,
  {
    files: typedFiles,
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
      globals: { React: 'readonly', URLSearchParams: 'readonly', console: 'readonly', process: 'readonly', Buffer: 'readonly', URL: 'readonly', fetch: 'readonly', AbortSignal: 'readonly', TextDecoder: 'readonly', navigator: 'readonly', document: 'readonly', window: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly', AbortController: 'readonly' },
    },
    plugins: { '@typescript-eslint': tsPlugin },
    rules: { ...tsPlugin.configs.recommended.rules, '@typescript-eslint/no-explicit-any': 'off' },
  },
];
