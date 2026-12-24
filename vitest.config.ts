import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// Hermetic tests: never let real Supabase credentials (from .env.local or the
// shell) reach the suite — otherwise the UI tests attempt real anonymous
// sign-ins over the network ("Could not start a session: fetch failed").
// Vite gives already-set process.env values priority over .env files, and
// builds import.meta.env at config time, so blanking them here makes
// supabaseEnabled=false => the app uses its local/offline store. Suites that
// need a cloud client mock '@/services/supabaseClient' themselves. Real-project
// checks live in `npm run check:connection`, which does not run under Vitest.
process.env.VITE_SUPABASE_URL = '';
process.env.VITE_SUPABASE_ANON_KEY = '';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'], testTimeout: 30000 },
});
