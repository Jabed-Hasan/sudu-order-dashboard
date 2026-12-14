/**
 * Jest runs two projects:
 * - server: the API and the shared rules, in Node, against a real PostgreSQL (in-memory PGlite, or TEST_DATABASE_URL).
 * - client: the Vue components, stores and HTTP client, in jsdom.
 *
 * TypeScript is compiled to CommonJS for the tests by ts-jest (type checking is `npm run typecheck`'s job),
 * and .vue files by client/test/vue-transform.cjs, which uses Vue's own SFC compiler.
 */

/** Transpile only: fast, and the same output for server and client code. */
const typescript = [
  'ts-jest',
  {
    tsconfig: {
      module: 'commonjs',
      target: 'es2022',
      esModuleInterop: true,
      isolatedModules: true,
      verbatimModuleSyntax: false,
      ignoreDeprecations: '6.0',
    },
  },
];

/** Source files import each other with NodeNext-style `.js` extensions; Jest resolves the `.ts` file. */
const stripJsExtension = { '^(\\.{1,2}/.*)\\.js$': '$1' };

/** @type {import('jest').Config} */
export default {
  // One test file at a time: each PGlite instance holds a full Postgres in WebAssembly memory,
  // and a shared TEST_DATABASE_URL cannot be reset by parallel files. The suite still runs in seconds.
  maxWorkers: 1,
  projects: [
    {
      displayName: 'server',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/server/test/**/*.test.ts', '<rootDir>/shared/**/*.test.ts'],
      transform: { '^.+\\.ts$': typescript },
      moduleNameMapper: stripJsExtension,
      setupFilesAfterEnv: ['<rootDir>/server/test/setup.ts'],
    },
    {
      displayName: 'client',
      testEnvironment: 'jsdom',
      // Load the CommonJS builds of Vue, Pinia and Vue Test Utils rather than their browser ES modules.
      testEnvironmentOptions: { customExportConditions: ['node', 'node-addons'] },
      testMatch: ['<rootDir>/client/test/**/*.test.ts'],
      moduleFileExtensions: ['ts', 'js', 'vue', 'json'],
      transform: {
        '^.+\\.ts$': typescript,
        '^.+\\.vue$': '<rootDir>/client/test/vue-transform.cjs',
      },
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/client/src/$1',
        '^@shared/(.*)$': '<rootDir>/shared/$1',
        ...stripJsExtension,
      },
      setupFilesAfterEnv: ['<rootDir>/client/test/setup.ts'],
    },
  ],
};
