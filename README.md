# EHRbase explorer

A small, read-only web app for looking around an [EHRbase](https://github.com/ehrbase/ehrbase)
openEHR CDR: browse patients and compositions as readable forms, pick fields
from a template to build a table, and run ad-hoc AQL.

![A vital signs composition rendered as labelled sections](docs/screenshots/composition.png)

> **Not a medical device.** This is a developer and data tool for inspecting
> a CDR. Don't use it for clinical decisions.

## Features

- **Overview**: patient, composition and template counts.
- **Browse**: templates → patients → compositions. A composition is rendered
  as labelled sections from its template's web template, with version history
  and the raw FLAT JSON one click away.
- **Field explorer**: tick fields of a template and get one row per
  composition, with the generated AQL to copy or open in the editor.
- **AQL editor**: ad-hoc queries (Ctrl/Cmd+Enter runs), with the uploaded
  templates listed for starter queries.
- **Shareable URLs**: every view has its own URL fragment (`#/ehrs/<id>`,
  `#/templates/<id>/fields?f=…`, `#/aql?q=…`), so links can be shared and the
  back button works.
- **Read-only proxy**: the app can't change anything in EHRbase, even if the
  account behind it could (see [The proxy](#the-proxy)).
- **Self-contained**: no CDN, web fonts, analytics or other outside requests;
  light and dark themes.

![The field explorer: three ticked fields, the generated AQL and the result table](docs/screenshots/field-explorer.png)

## Quickstart

Try it with synthetic data: `compose.yaml` runs EHRbase 2.24.0, its Postgres,
20 synthetic patients (from `cdr/seed.sh`) and the explorer, built from this
checkout. You need Docker with Compose v2.

```sh
git clone https://github.com/pwgn/ehrbase-explorer.git && cd ehrbase-explorer
docker compose up -d --build --wait   # a minute or two the first time
# open http://127.0.0.1:8090
docker compose down -v                # stop and delete the demo data
```

Only the explorer is published, on `127.0.0.1:8090`. EHRbase and Postgres are
on an internal network with no route out, reachable only through the
explorer's read-only proxy. The passwords in `compose.yaml` are inline and
demo-only, and the data is in a named volume, so `down -v` resets it.

## Use with your own EHRbase

Tagged releases are published as `ghcr.io/pwgn/ehrbase-explorer:<version>`
(amd64 and arm64, with provenance and an SBOM). Point it at EHRbase with
`EHRBASE_URL`: scheme, host and port, with EHRbase on its default `/ehrbase`
context path.

```sh
docker run -d --rm --name ehrbase-explorer -p 127.0.0.1:8090:8080 \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
  -e EHRBASE_URL=http://ehrbase.internal:8080 \
  -e EHRBASE_USER=explorer -e EHRBASE_PASSWORD=… \
  ghcr.io/pwgn/ehrbase-explorer:0.1   # http://127.0.0.1:8090
```

- **On the same Docker network** as the EHRbase container, use its service
  name: `-e EHRBASE_URL=http://ehrbase:8080`.
- **EHRbase published on the host:** the default, `http://host.containers.internal:8081`,
  works as is with Podman. Docker needs `--add-host=host.containers.internal:host-gateway`.
- **The hardening flags** are optional but recommended. Everything nginx
  writes (pid file, proxy buffers, the config it renders at start) is under
  `/tmp`, so a read-only root filesystem needs only that tmpfs; without it the
  container stops with an error rather than starting half-configured.
- **Port 8080:** the container runs as the unprivileged nginx user (uid 101)
  and listens on 8080.
- The container won't start if the credentials are set inconsistently or
  `EHRBASE_URL` has a path. To build the image yourself: `docker build -t ehrbase-explorer .`

> **The app has no login of its own.** Anyone who can reach it can read every
> record the EHRbase account behind it can read. Keep it on localhost (as
> above) or put it behind your own authenticating reverse proxy.

### EHRbase credentials

The proxy adds them to every request to EHRbase, so they never reach the
browser; it also drops any `Authorization` header the browser sends. Set them
in the environment of the container (or of `npm run dev`):

| Variable | Meaning |
| --- | --- |
| `EHRBASE_USER`, `EHRBASE_PASSWORD` | Basic auth (`SECURITY_AUTHTYPE=BASIC` in EHRbase) |
| `EHRBASE_PASSWORD_FILE` | Container only: read the password from a file, e.g. a Docker secret. It must be readable by uid 101, the user nginx runs as (e.g. mode `0444`, or a compose secret with `uid: "101"`). Prefer it to `EHRBASE_PASSWORD`, which stays readable in the container's environment (`docker inspect`) |
| `EHRBASE_AUTHORIZATION` | The whole header value instead, e.g. `Bearer <token>` |

Without any of them, requests go to EHRbase unauthenticated. Give the explorer
an account with the least access that works: it only needs to read.

### The proxy

The app talks to EHRbase only through its own proxy (nginx in the container,
Vite in development), and that proxy is **read-only**. It forwards only what
the app uses: `GET`/`HEAD` in the openEHR REST API (`/ehrbase/rest/openehr/v1/…`)
and `POST` to `…/query/aql`. Anything else gets `405`, and the rest of EHRbase
(admin and management APIs) gets `404`. Paths with syntax the app never sends
(`;`, `//`, dot segments, encoded `.`, `/` or `\`) get `400`, so EHRbase can't
read a path differently from the proxy. Because the browser stays on one
origin, EHRbase needs no CORS config.

## Privacy & network

- **No outside requests.** The app loads nothing from other hosts (no CDN, web
  fonts, analytics or telemetry) and sends data nowhere but its own proxy, and
  from there to EHRbase. CI checks that the built bundle names no outside
  host beyond a short allowlist (XML namespaces and React's error-page link,
  neither of which it fetches).
- **Enforced by the browser.** The container sends a strict Content Security
  Policy: scripts, styles, fonts and images from its own origin only, and
  `connect-src 'self'`, so a dependency that starts calling out is blocked. It
  doesn't stop a script from navigating the whole page elsewhere; that needs
  trusted code. It also sends `nosniff`, `no-referrer` and
  `frame-ancestors 'none'`. Hosting `dist/` elsewhere? Copy the headers from
  `nginx/default.conf.template`.
- **Nothing stored in the browser** but the theme choice (`localStorage`).
  Query results are kept in memory only, never written to browser storage.
- **Logs:** nginx writes an access log to stdout, as the official image does.
  Request paths in it contain EHR ids, composition ids and template ids; AQL
  queries are sent in the request body and aren't logged. URL fragments
  (`#/aql?q=…`) never leave the browser.
- **Works offline**, given a reachable EHRbase: fonts are bundled.

## Compatibility

- **EHRbase:** tested with 2.24.0, without authentication and with basic auth.
  It uses the openEHR REST API v1 and AQL, so other 2.x versions likely work;
  reports welcome.
- **Browsers:** tested in Chromium; current Firefox and Safari should work.
- **Container:** amd64 and arm64; Docker or Podman.
- **Development:** Node 22.

## Development

```sh
npm install
npm run dev          # http://localhost:9001, proxies to EHRbase at localhost:8081
npm run build        # type check and production build
npm run lint
npm test             # unit tests (Vitest)
npm run check:urls   # after build: dist/ may name only allowlisted hosts
```

`cdr/` runs an EHRbase to develop against (`cd cdr && cp -n .env.example .env &&
docker compose up -d --wait && ./seed.sh`), or set `EHRBASE_URL` to point the
dev server at another one. [CONTRIBUTING.md](CONTRIBUTING.md) covers the local
CDR, the code layout and conventions. `scripts/demo-smoke.sh` starts the demo
from nothing and checks it from outside; CI runs it on every pull request.

Stack: React, TypeScript, Vite, TanStack Query and Table, CodeMirror, Tailwind,
shadcn/ui-style components (Radix primitives, Lucide icons).

## Security

- **No login.** Anyone who can reach the app can read everything the EHRbase
  account behind it can read. Restricting access is up to whoever runs it.
- **Read-only, not read-limited.** The proxy refuses writes, but AQL can read
  any data the account can, so give it the least access that works.
- **Synthetic data only** in demos, screenshots and bug reports.

## License

MIT – see [LICENSE](LICENSE).
