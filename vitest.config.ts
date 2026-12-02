import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['packages/**/src/**/*.test.ts', 'apps/game-server/test/**/*.test.ts'], testTimeout: 60_000, pool: 'forks' },
  resolve: { alias: { '@dctc/game-rules': new URL('./packages/game-rules/src/index.ts', import.meta.url).pathname, '@dctc/battle-engine': new URL('./packages/battle-engine/src/index.ts', import.meta.url).pathname } } });
