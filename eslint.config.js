import { defineConfig } from 'eslint/config';
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

// Covers subpaths such as @electric-sql/pglite/live, which `paths` would miss.
const PGLITE = {
  regex: '^@electric-sql/pglite(/|$)',
  message: 'PGlite belongs to the web app; in a phone app bundle it adds megabytes of WASM.',
};

// Circle manager files reach their own db/ and services/ with two or three steps up, so a depth test cannot find another app.
const MANAGER_ONLY_IMPORTS_FROM_CORE = [
  {
    regex: '^(\\./)?(\\.\\./)+(apps/)?(cbc-scout|birdspotter)(/|$)',
    message: 'Apps import from the circle manager, never the reverse.',
  },
  {
    group: ['@birdspotter/*', '!@birdspotter/birding-core'],
    message: 'Apps import from the circle manager, never the reverse.',
  },
];

export default defineConfig(
  { ignores: ['**/dist', 'node_modules', '.venv'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    files: ['packages/birding-core/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            PGLITE,
            {
              // Core files sit at most one folder below src/, so two steps up leaves the package.
              regex: '^(\\./)?(\\.\\./){2,}',
              message: 'The birding core must not import from an app. Move the code into the core, or pass it in.',
            },
            {
              group: ['@birdspotter/*', '!@birdspotter/birding-core'],
              message: 'The birding core must not import from an app.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            PGLITE,
            {
              regex: '/src/db(/|$)',
              message: "A phone app must not import the web app's database; it would pull PGlite into its bundle.",
            },
          ],
        },
      ],
    },
  },
  {
    // Replaces the apps rule above, so the circle manager may use its own database.
    files: ['apps/cbc-manager/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              ...PGLITE,
              message: 'Circle manager code talks to the database through DbClient (src/db/queryable.ts), so another client can replace PGlite.',
            },
            ...MANAGER_ONLY_IMPORTS_FROM_CORE,
          ],
        },
      ],
    },
  },
  {
    // Replaces the circle manager rule above: the in-browser factory and tests open PGlite itself.
    files: [
      'apps/cbc-manager/src/db/pgliteDb.ts',
      'apps/cbc-manager/src/db/testing/**/*.ts',
      'apps/cbc-manager/**/*.test.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': ['error', { patterns: MANAGER_ONLY_IMPORTS_FROM_CORE }],
    },
  },
  {
    // Replaces the apps rule above for these files, so it repeats PGLITE.
    files: ['apps/birdspotter/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            PGLITE,
            {
              // App files sit at most one folder below src/, so two steps up leaves the app.
              regex: '^(\\./)?(\\.\\./){2,}',
              message: 'Birdspotter imports only the birding core, never the circle manager or CBC Scout.',
            },
            {
              group: ['@birdspotter/*', '!@birdspotter/birding-core'],
              message: 'Birdspotter imports only the birding core, never the circle manager or CBC Scout.',
            },
          ],
        },
      ],
    },
  },
  {
    // Replaces the apps rule above: the local database server runs PGlite in Node, and ships
    // to npm on its own, so it imports nothing from the other workspaces.
    files: ['apps/cbc-local-db/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // Server files sit directly in src/, so one step up leaves the package's source.
              regex: '^(\\./)?(\\.\\./)+',
              message: 'The local database server ships to npm alone; it imports nothing from the other workspaces.',
            },
            {
              group: ['@birdspotter/*'],
              message: 'The local database server ships to npm alone; it imports nothing from the other workspaces.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/*/public/sw.js'],
    languageOptions: {
      globals: {
        self: 'readonly',
        URL: 'readonly',
        fetch: 'readonly',
        caches: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
      },
    },
  },
);
