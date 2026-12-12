module.exports = {
  testEnvironment: 'node',
  modulePathIgnorePatterns: ['<rootDir>/artifacts/', '<rootDir>/.release/', '<rootDir>/.worktrees/', '<rootDir>/.next/'],
  testMatch: ['<rootDir>/components/workspace/tests/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
  transform: { '^.+\\.[jt]sx?$': '<rootDir>/scripts/test-typescript.cjs' },
  transformIgnorePatterns: ['node_modules[/\\\\](?!three[/\\\\]examples[/\\\\]jsm[/\\\\](utils[/\\\\]BufferGeometryUtils|geometries[/\\\\]RoundedBoxGeometry)\\.js$)'],
};
