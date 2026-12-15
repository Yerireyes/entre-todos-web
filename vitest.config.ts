import { defineConfig } from 'vitest/config';

// Configuración propia (sin los plugins de vite.config.ts): los tests cubren la lógica de
// sesión, que no necesita navegador ni React.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
