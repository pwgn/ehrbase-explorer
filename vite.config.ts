import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'

// EHRbase settings, the same variables as the container (see
// nginx/19-ehrbase-env.envsh). EHRbase from cdr/compose.yaml by default:
// scheme, host and port, with EHRbase on its default /ehrbase context path.
const ehrbaseUrl = (process.env.EHRBASE_URL ?? 'http://localhost:8081').replace(/\/$/, '')

// Checked when the dev or preview server starts, not when the config loads,
// so a build doesn't depend on these. Returns the Authorization header the
// proxy adds, so credentials never reach the browser.
function readEhrbaseAuth(): string | undefined {
  if (URL.parse(ehrbaseUrl)?.pathname !== '/')
    throw new Error(`EHRBASE_URL takes scheme, host and port only (EHRbase on /ehrbase), not a path: ${ehrbaseUrl}`)
  const { EHRBASE_USER: user, EHRBASE_PASSWORD: password, EHRBASE_AUTHORIZATION: header } = process.env
  if (user && header) throw new Error('Set EHRBASE_USER/EHRBASE_PASSWORD or EHRBASE_AUTHORIZATION, not both')
  if (password && !user) throw new Error('EHRBASE_PASSWORD is set but EHRBASE_USER is empty')
  if (user && !password) throw new Error('EHRBASE_USER is set but EHRBASE_PASSWORD is empty')
  return user ? `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}` : header || undefined
}
let authorization: string | undefined

const API = '/ehrbase/rest/openehr/v1/'
const AQL = `${API}query/aql`
// Path syntax the app never sends and EHRbase (Tomcat) may read differently
// from this check: `;` parameters (`..;`), encoded `.`, `/` or `\`, `\`, `//`
// and dot segments. Same pattern as nginx/default.conf.template.
const UNSAFE_PATH = /;|%2[ef]|%5c|\\|\/\/|\/\.\.?(\/|$)/i

// The proxy is read-only, like nginx/default.conf.template (keep them in
// step): reads in the openEHR REST API, plus POSTed AQL queries. Anything
// else under /ehrbase is refused before it reaches the proxy. Mounted on
// every path rather than on '/ehrbase', so it sees all that the proxy sees.
const guard: Connect.NextHandleFunction = (req, res, next) => {
  const url = req.url ?? ''
  if (!url.startsWith('/ehrbase')) return next()
  const path = url.split('?')[0]
  const method = req.method ?? ''
  let status = 0
  if (UNSAFE_PATH.test(path)) status = 400
  else if (path === AQL) status = ['GET', 'HEAD', 'POST'].includes(method) ? 0 : 405
  else if (path.startsWith(API)) status = ['GET', 'HEAD'].includes(method) ? 0 : 405
  else status = 404
  if (!status) return next()
  res.statusCode = status
  res.end()
}

function ehrbaseProxy(): Plugin {
  return {
    name: 'ehrbase-proxy',
    // `vite preview` reuses server.proxy, so it gets the same guard.
    configureServer(server) {
      authorization = readEhrbaseAuth()
      server.middlewares.use(guard)
    },
    configurePreviewServer(server) {
      authorization = readEhrbaseAuth()
      server.middlewares.use(guard)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), ehrbaseProxy()],
  server: {
    // Binds 127.0.0.1 by default; `npm run dev:box` binds 0.0.0.0 (see
    // docs/dev-box.md). Vite answers only for localhost and IP addresses,
    // plus the comma-separated host names in DEV_ALLOWED_HOSTS, such as a
    // reverse proxy's name in front of it.
    port: 9001,
    strictPort: true,
    allowedHosts: (process.env.DEV_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean),
    // Some sandboxes (gVisor) get no file-change events for edits made
    // through a bind mount, so `dev:box` polls instead.
    watch: process.env.VITE_POLL ? { usePolling: true, interval: 300 } : undefined,
    // Proxying keeps the browser on one origin, so EHRbase needs no CORS config.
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
