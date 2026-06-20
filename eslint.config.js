import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'server/dist',
    '**/dist/**',
    'node_modules',
    '**/node_modules/**',
    // Build artifacts / vendor scripts
    '*.user.js',
    '**/*.user.js',
    'coverage',
    // CommonJS scripts (use require/module.exports, not ESM)
    '*.cjs',
    '**/*.cjs',
    // Test scripts
    'server/test-*.mjs',
    'test-*.mjs',
    '**/test-*.mjs',
    'server/quick-server.js',
    'replace-map.js',
    '**/replace-map.js',
    // Config file (uses ESM and is meta-config)
    'eslint.config.js',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // Allow unused variables that start with underscore (common convention)
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      // React 19 strict rules - allow setState in effects (controlled via Promise.resolve wrap)
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/purity': 'off',
      // Allow Fast Refresh to coexist with helper exports (toast, notification helpers)
      'react-refresh/only-export-components': 'off',
    },
  },
  // Loose config for non-app scripts / build artifacts
  {
    files: ['**/*.{js,cjs,mjs}', '*.user.js'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'commonjs',
      globals: globals.node,
    },
    rules: {
      // Disable all type-related rules for .js files
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
])
