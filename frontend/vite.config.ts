import { createHash } from 'node:crypto'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig(({ command, mode }) => {
  const project = process.cwd()
  const { API_PROXY_TARGET, VITE_USE_MOCK_API, VITE_API_BASE_URL } = loadEnv(mode, project, '')
  const portal = mode === 'portal'
  const demo = !portal && (VITE_USE_MOCK_API === 'true' || (command === 'serve' && mode === 'development' &&
    VITE_USE_MOCK_API !== 'false' && !VITE_API_BASE_URL && !API_PROXY_TARGET))
  return {
    plugins: [react(), tailwind()],
    optimizeDeps: { include: ['docx'] },
    build: { license: true, assetsInlineLimit: 0 },
    define: {
      __JAS_DEMO__: JSON.stringify(demo),
      __JAS_CABINET__: JSON.stringify(portal),
      ...(portal ? { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('') } : {}),
    },
    server: {
      host: '127.0.0.1',
      strictPort: true,
      watch: { ignored: ['**/output/**'] },
      headers: { 'X-Jas-Maman-Instance': createHash('sha256').update(project.toLowerCase()).digest('hex') },
      proxy: API_PROXY_TARGET ? {
        '/api': { target: API_PROXY_TARGET },
        ...(portal ? { '/cabinet': { target: API_PROXY_TARGET } } : {}),
      } : undefined,
    },
  }
})
