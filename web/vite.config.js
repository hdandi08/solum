import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { routePreload } from './build/routePreload.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  return {
    plugins: [react(), routePreload({ productionGuide: env.VITE_GUIDED_LANDING_ENABLED === 'true' })],
    build: { manifest: true },
  };
})
