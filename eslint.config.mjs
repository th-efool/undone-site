import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

// Module boundaries (see src/modules/README.md). A module may import another
// module's `shared/` layer freely; reaching into another module's `client/` or
// `server/` internals is flagged. Warn-level until existing crossings are cleaned up.
const MODULES = ['auth-user', 'cohort', 'cohort-builder', 'feed-home', 'landing', 'messaging', 'notes', 'social', 'studyroom'];
const moduleBoundaries = MODULES.map((name) => ({
  files: [`src/modules/${name}/**/*.{ts,tsx}`],
  rules: {
    'no-restricted-imports': [
      'warn',
      {
        patterns: MODULES.filter((other) => other !== name).map((other) => ({
          group: [`@/src/modules/${other}/client/**`, `@/src/modules/${other}/server/**`],
          message: `Cross-module import into ${other} internals. Use ${other}/shared or move the contract to src/shared.`,
        })),
      },
    ],
  },
}));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...moduleBoundaries,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    '.tmp/**',
    'build/**',
    'next-env.d.ts',
  ]),
]);

export default eslintConfig;
