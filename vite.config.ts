import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// EHRbase from cdr/compose.yaml. Proxying keeps the browser on one
// origin, so EHRbase needs no CORS config.
const ehrbaseUrl = process.env.EHRBASE_URL ?? 'http://localhost:8081'

// Credentials for EHRbase, added by the proxy so they never reach the browser
// (same variables as the container; see nginx/19-ehrbase-auth.envsh).
function ehrbaseAuthorization(): string | undefined {
  const { EHRBASE_USER: user, EHRBASE_PASSWORD: password, EHRBASE_AUTHORIZATION: header } = process.env
  if (user && header) throw new Error('Set EHRBASE_USER/EHRBASE_PASSWORD or EHRBASE_AUTHORIZATION, not both')
  if (user) {
    if (!password) throw new Error('EHRBASE_USER is set but EHRBASE_PASSWORD is empty')
    return `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`
  }
  return header || undefined
}
const authorization = ehrbaseAuthorization()

const API = '/ehrbase/rest/openehr/v1/'
const AQL = `${API}query/aql`

// The proxy is read-only, like nginx/default.conf.template (keep them in
// step): reads in the openEHR REST API, plus POSTed AQL queries. Anything
// else under /ehrbase is refused before it reaches the proxy.
function ehrbaseGuard(): Plugin {
  return {
    name: 'ehrbase-guard',
    configureServer(server) {
      server.middlewares.use('/ehrbase', (req, res, next) => {
        // Mounted on /ehrbase, so req.url is the rest; originalUrl is the full
        // path. Check the normalised path and forward exactly that, so dot
        // segments can't make EHRbase see a different path than was checked.
        const url = new URL(req.originalUrl ?? '', 'http://localhost')
        const path = url.pathname
        req.url = path.slice('/ehrbase'.length) + url.search
        const allowed = path === AQL ? ['GET', 'HEAD', 'POST'] : path.startsWith(API) ? ['GET', 'HEAD'] : []
        if (allowed.includes(req.method ?? '')) return next()
        res.statusCode = allowed.length ? 405 : 404
        res.end()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), ehrbaseGuard()],
  server: {
    // Binds 127.0.0.1 by default; `npm run dev:box` binds 0.0.0.0 for the
    // dev box, which serves it at https://ehrbase-explorer.dev.lokalhost.one.
    port: 9001,
    strictPort: true,
    allowedHosts: ['ehrbase-explorer.dev.lokalhost.one'],
    // The dev box (gVisor) gets no file-change events for edits made from the
    // host through the bind mount, so `dev:box` polls instead.
    watch: process.env.VITE_POLL ? { usePolling: true, interval: 300 } : undefined,
    proxy: {
      '/ehrbase': {
        target: ehrbaseUrl,
        changeOrigin: true,
        configure: (proxy) =>
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.removeHeader('authorization')
            if (authorization) proxyReq.setHeader('Authorization', authorization)
          }),
      },
    },
  },
})
