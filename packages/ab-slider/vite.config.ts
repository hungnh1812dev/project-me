import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Differs from cms-admin (5173) and web (5174) so all can run together. */
const PLAYGROUND_PORT = 5175;

/** The playground only: the package itself is built by tsup, never by Vite (AS-38). */
export default defineConfig({
  plugins: [react()],
  server: { port: PLAYGROUND_PORT, strictPort: true },
});
