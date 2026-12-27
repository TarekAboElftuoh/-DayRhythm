import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'threads',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'broker/**/*.test.ts', 'server/**/*.test.ts'],
    exclude: ['node_modules', '.agents', 'dist'],
  },
});
