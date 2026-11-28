#!/usr/bin/env node
// Fails if the built app (dist/ by default) mentions an absolute URL on a
// host outside the allowlist. The app talks to its own origin only; a new
// host in the bundle usually means a dependency that phones home or loads
// from a CDN. The CSP would block it in the browser, but this catches it at
// review time.
//
//   node scripts/check-external-urls.mjs [dir]
//
// Allowed hosts are ones that appear only as identifiers, never fetched:
// XML namespace URIs (www.w3.org) and React's error-message links (react.dev).
import { readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'

const ALLOWED = new Set(['www.w3.org', 'react.dev'])
// Every file except fonts and raster images, which can't hold a URL that gets
// requested. Read as latin1 so any file, text or not, can be searched.
const SKIP = new Set(['.woff', '.woff2', '.ttf', '.otf', '.eot', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico'])
const URL_RE = /\b(?:https?|wss?|ftp):\/\/([a-z0-9.-]+)/gi

const root = process.argv[2] ?? 'dist'

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* files(path)
    else if (!SKIP.has(extname(entry.name).toLowerCase())) yield path
  }
}

const found = new Map() // host → Set of files
let scanned = 0
for (const file of files(root)) {
  scanned++
  for (const [, host] of readFileSync(file, 'latin1').matchAll(URL_RE)) {
    const h = host.toLowerCase().replace(/\.$/, '')
    if (ALLOWED.has(h)) continue
    if (!found.has(h)) found.set(h, new Set())
    found.get(h).add(relative(root, file))
  }
}

if (scanned === 0) {
  console.error(`check-external-urls: no files to check in ${root}; run the build first`)
  process.exit(1)
}
if (found.size > 0) {
  console.error(`check-external-urls: hosts outside the allowlist in ${root}:`)
  for (const [host, where] of found) console.error(`  ${host}  (${[...where].join(', ')})`)
  console.error('Remove the dependency or, if the URL is never requested, add the host to ALLOWED.')
  process.exit(1)
}
console.log(`check-external-urls: ${scanned} files, only allowed hosts (${[...ALLOWED].join(', ')})`)
