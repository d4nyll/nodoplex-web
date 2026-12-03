import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Expose NODOPLEX_* variables to the app, so that the app code does not
  // depend on how it is deployed. Vite exposes only variables with this prefix.
  envPrefix: 'NODOPLEX_',
})
