import { defineConfig } from 'vitest/config';

// Config separada: os testes de regras rodam em Node (sem jsdom) e precisam do emulador do Firestore.
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/rules/**/*.rules-spec.ts'],
    testTimeout: 30000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
});
