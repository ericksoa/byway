import { defineConfig } from 'vite'

// Keep the inspector out of the drive's initial download.
export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'facade.html'] } },
})
