import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      'dist',
      'dist-*',
      'node_modules',
      'playwright-report',
      'test-results',
      '.claude',
      '.superpowers',
      'app/ios',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      'no-var': 'error',
      'prefer-const': 'error',
      'prefer-arrow-callback': 'error',
      'object-shorthand': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  // Schichten (Plan Hub): Spiellogik und KI ohne Oberfläche und Netz, Spiele am Tisch ohne Netz (Züge über doAct),
  // der äußere Rahmen nur über src/core/api.ts, damit eine Swift-Hülle ihn später übernehmen kann
  {
    files: ['src/game/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/ui/**', '**/net/**', '**/bots/**', '**/dev/**', '**/open/**'],
              message: 'src/game kennt weder DOM noch Netz noch KI.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/bots/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/ui/**', '**/net/**'],
              message: 'Die KI entscheidet nur auf Basis der View, ohne Oberfläche und Netz.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/ui/pasch/**/*.ts', 'src/ui/render/pasch.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/net/**', '!**/net/dispatch'],
              message: 'Ein Spiel am Tisch spricht nicht mit dem Netz, Züge gehen über doAct.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/frame/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/net/**', '**/ui/app'],
              message: 'Der äußere Rahmen spricht mit dem Kern nur über src/core/api.ts.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['tests/**', 'app/*.mjs', '*.config.ts', '*.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
);
