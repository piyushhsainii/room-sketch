module.exports = {
  rootDir: '..',
  testEnvironment: 'node',
  // Route grids make millions of Math calls; avoid Jest VM proxy overhead.
  sandboxInjectedGlobals: ['Math'],
  modulePathIgnorePatterns: ['<rootDir>/artifacts/', '<rootDir>/.release/', '<rootDir>/.worktrees/', '<rootDir>/.next/'],
  testMatch: ['**/mcp/tests/**/*.test.ts', '**/lib/live-agent/tests/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1', '^server-only$': '<rootDir>/mcp/tests/server-only.cjs' },
  transform: { '^.+\\.tsx?$': '<rootDir>/scripts/test-typescript.cjs' },
};
