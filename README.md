# EHRbase explorer

Small React + Vite app for exploring an [EHRbase](https://github.com/ehrbase/ehrbase)
openEHR CDR:

- **Browse** – overview (patient, composition and template counts), templates →
  patients → compositions, rendered as labelled sections using the template's web template.
  A field explorer lets you tick fields of a template and get one row per
  composition, plus the generated AQL.
- **AQL** – editor for ad-hoc queries (Ctrl/Cmd+Enter runs), with the uploaded
  templates listed in the sidebar for starter queries.

Every view has its own URL fragment (`#/ehrs/<id>`, `#/templates/<id>/fields?f=…`,
`#/aql?q=…`; see `src/lib/route.ts`), so links can be shared and the back button
works. Hash routing needs no server-side config.

Stack: React, TypeScript, Vite, TanStack Query, TanStack Table, CodeMirror, Tailwind,
shadcn/ui-style components (Radix primitives, Lucide icons). Light and dark themes.

## Requirements

An EHRbase instance (tested with 2.24), by default at
`http://localhost:8081/ehrbase`, without authentication or with basic auth
(see [EHRbase credentials](#ehrbase-credentials)). `cdr/` has one ready to run.

The app talks to EHRbase through its own proxy (Vite in development, nginx in
the container), and that proxy is **read-only**. It forwards only what the app
uses: `GET`/`HEAD` in the openEHR REST API (`/ehrbase/rest/openehr/v1/…`) and
`POST` to `…/query/aql`. Anything else gets `405`, and the rest of EHRbase
(admin and management APIs) gets `404`. Paths with syntax the app never sends
(`;`, `//`, dot segments, encoded `.`, `/` or `\`) get `400`, so EHRbase can't
read a path differently from the proxy. The two configs are kept in step:
`nginx/default.conf.template` and the guard in `vite.config.ts`.

> **Note:** the app has no login of its own. Anyone who can reach it can read
> every record the EHRbase account behind it can read. Run it on localhost (the
> commands below bind to `127.0.0.1`) or behind your own authenticating proxy.

### EHRbase credentials

The proxy adds them to every request to EHRbase, so they never reach the
browser; it also drops any `Authorization` header the browser sends. Set them
in the environment of `npm run dev` or the container:

| Variable | Meaning |
| --- | --- |
| `EHRBASE_USER`, `EHRBASE_PASSWORD` | Basic auth (`SECURITY_AUTHTYPE=BASIC` in EHRbase) |
| `EHRBASE_PASSWORD_FILE` | Container only: read the password from a file, e.g. a Docker secret. It must be readable by uid 101, the user nginx runs as (e.g. mode `0444`, or a compose secret with `uid: "101"`). Prefer it to `EHRBASE_PASSWORD`, which stays readable in the container's environment (`docker inspect`) |
| `EHRBASE_AUTHORIZATION` | The whole header value instead, e.g. `Bearer <token>` |

Give the explorer an account with the least access that works: it only needs
to read. The `cdr/` stack can run with basic auth to try this; see `cdr/.env.example`.

## Demo

`compose.yaml` at the root runs everything in one go: EHRbase 2.24.0, its
Postgres, the `cdr/seed.sh` synthetic patients and the explorer, built from
this checkout. Only the explorer is published, on `127.0.0.1:8090`; EHRbase
and Postgres are on an internal network with no route out, reachable only
through the explorer's read-only proxy.

```sh
docker compose up -d --build --wait   # a minute or two the first time
# http://127.0.0.1:8090
docker compose down -v                # stop and delete the demo data
```

Its passwords are inline and demo-only, and the data is in a named volume, so
`down -v` resets it. For development against a CDR you keep, use `cdr/`
(below). `scripts/demo-smoke.sh` starts the demo from nothing and checks it
from outside; CI runs it on every pull request.

## Local CDR

`cdr/compose.yaml` runs EHRbase 2.24.0 and its Postgres, with EHRbase published
on `127.0.0.1:8081` only. Data lives in `cdr/data/<service>`, and the DB
passwords come from `cdr/.env` (git-ignored).

```sh
cd cdr
cp .env.example .env            # then set real passwords
docker compose up -d --wait     # EHRbase takes ~30 s to become healthy
./seed.sh                       # needs curl, jq, GNU date
```

`seed.sh` uploads the OPTs in `cdr/templates/` (IDCR Vital Signs Encounter,
Problem List and Laboratory Test Report, from EHRbase's test data). It then creates
20 synthetic patients (`SYN-0001`…, namespace `ehrbase-explorer:synthetic`),
each with 2–4 vital-signs encounters, a problem list and sometimes a lab report.
The problem lists of `SYN-0001`…`SYN-0004` then get later versions (an updated
description, and for two of them an added problem), so there's version history to browse.
The data is deterministic, and reruns skip templates and patients that already
exist. `PATIENTS=50 ./seed.sh` makes more, and `EHRBASE_URL` points the script elsewhere.

To start from nothing, remove the data directory as well; `down -v` doesn't
touch bind mounts, and the files belong to the Postgres container's user:

```sh
docker compose down -v
docker run --rm -v "$PWD/data:/data" ehrbase/ehrbase-v2-postgres:16.2 sh -c 'rm -rf /data/*'
```

`compose.box.yaml` is only for hosts where Docker's embedded DNS doesn't work
(e.g. a gVisor sandbox). Enable it with `COMPOSE_FILE=compose.yaml:compose.box.yaml` in `.env`.

> **Run the CDR in one place only.** `cdr/data/postgres` is a bind mount, so a
> second `docker compose up` from another Docker daemon that sees the same folder
> (e.g. the host *and* the dev box, which mounts this repo at `/work`) starts a
> second Postgres on the same data directory. The two don't detect each other
> across containers, and that can corrupt the database. Check `docker ps` in both
> places before starting it.

## Run

```sh
npm install
npm run dev       # http://localhost:9001
npm run build
npm run lint
npm run check:urls   # after build: dist/ may name only allowlisted hosts
```

`npm run dev:box` binds `0.0.0.0:9001` instead and polls for file changes. Use it only behind the dev
box's proxy (https://ehrbase-explorer.dev.lokalhost.one, the one host Vite
accepts; see `allowedHosts` in `vite.config.ts`), because of the note above.

The dev server proxies the read-only part of `/ehrbase/*` to EHRbase, so no CORS config is needed.
Override the target with `EHRBASE_URL`, e.g. `EHRBASE_URL=http://localhost:8080 npm run dev`.

Without Node on the host, npm can run in a container; `--network=host` lets the
Vite proxy reach EHRbase on `localhost`:

```sh
alias npm='podman run --rm -it --userns=keep-id --network=host -v "$PWD":/work:Z -w /work -e npm_config_cache=/tmp/npm docker.io/library/node:22 npm'
# or with Docker
alias npm='docker run --rm -it --network=host -v "$PWD":/work -w /work -u "$(id -u):$(id -g)" -e npm_config_cache=/tmp/npm docker.io/library/node:22 npm'
```

## Dev box

On the dev box everything runs inside the project container
(`proj-ehrbase-explorer`, repo mounted at `/work`). The container has its own
Docker daemon, so the CDR stack runs there, not on the host. Vite serves the app at
https://ehrbase-explorer.dev.lokalhost.one through the host's Caddy proxy.

```sh
# from the host; drop the `docker exec … bash -c` wrapper when already inside the box
docker exec -u dev proj-ehrbase-explorer bash -c 'cd /work/cdr && docker compose ps'   # CDR status
docker exec -u dev proj-ehrbase-explorer bash -c 'cd /work/cdr && docker compose up -d --wait'

# (re)start the app; logs go to /tmp/vite-box.log in the box
docker exec -u dev proj-ehrbase-explorer bash -c '
  pkill -f "[v]ite --host" ; cd /work &&
  nohup setsid npm run dev:box > /tmp/vite-box.log 2>&1 < /dev/null &'
```

## Updating

**Code changes** (`src/`, `index.css`) hot-reload; nothing to restart. On the dev
box, `dev:box` polls for changes (`VITE_POLL=1`), because edits made from the
host through the bind mount don't send file-change events into the gVisor sandbox.

**Dependencies:** after `npm install` or a `package.json` change, restart Vite
(see above or stop and rerun `npm run dev`). It pre-bundles dependencies at
startup and won't pick up new ones reliably until it restarts. Check the result with
`npm run build && npm run lint` (`build` runs the type check).

**UI components** follow [shadcn/ui](https://ui.shadcn.com) conventions, but
they are maintained by hand in `src/components/ui/`, not generated by the
shadcn CLI. There's no `components.json` and no `@/` path alias. To add one:

1. Install what it needs. Radix primitives come from the single `radix-ui`
   package (`import { Checkbox as CheckboxPrimitive } from 'radix-ui'`) and icons from `lucide-react`.
2. Copy the component source from ui.shadcn.com into `src/components/ui/<name>.tsx`.
3. Change `@/lib/utils` to the relative `../../lib/utils`, and drop any
   variants or colours that don't exist here.
4. Use the theme's colour classes (`bg-card`, `text-muted-foreground`, `border`,
   `bg-primary-soft`, `bg-warning-soft`, …). Raw Tailwind colours like `gray-500`
   don't follow dark mode.

Keep `ui/` files to components only (no exported constants or helpers), or
oxlint's `only-export-components` rule warns.

**Theme:** colours, radii and fonts are CSS variables in `src/index.css`. `:root` is
light, `.dark` is dark, and `@theme inline` exposes them as Tailwind classes. To add a
colour, define it in both `:root` and `.dark` and map it in `@theme inline`.
`public/theme-init.js`, loaded from `index.html`, sets the `dark` class before first paint (from `localStorage`
`theme`, else the system preference), and `src/lib/theme.ts` keeps React in step.
The fonts (Inter, JetBrains Mono) are bundled via `@fontsource-variable/*`, so
the app works without internet access.

**EHRbase / Postgres:** bump the image tags in `cdr/compose.yaml`, then
`docker compose up -d --wait` in `cdr/`, wherever the CDR runs. Back up or
reset `cdr/data/` first when the Postgres major version changes. New templates
go in `cdr/templates/` and are uploaded by `seed.sh`.

## Container

> **Port 8080:** the container listens on 8080, not 80 as in earlier versions.
> Update `-p …:80` mappings to `-p …:8080`.

Tagged releases are published as `ghcr.io/pwgn/ehrbase-explorer:<version>`
(amd64 and arm64, with provenance and an SBOM); or build it yourself.

Multi-stage build: Node builds `dist/`, unprivileged nginx (uid 101, port
8080) serves it and proxies the read-only part of `/ehrbase/*` (see
[Requirements](#requirements)) to `EHRBASE_URL`: scheme, host and port, with
EHRbase on its default `/ehrbase` context path. The default is
`http://host.containers.internal:8081`, i.e. EHRbase published on the host.

```sh
podman build -t ehrbase-explorer .
podman run -d --rm --name ehrbase-explorer -p 127.0.0.1:8090:8080 \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
  ehrbase-explorer   # http://127.0.0.1:8090
```

The hardening flags are optional but recommended. Everything nginx writes (pid
file, proxy buffers, the config it renders at start) is under `/tmp`, so a
read-only root filesystem needs only that tmpfs; without it the container stops
with an error rather than starting half-configured.

On a shared network with the EHRbase container, point it there instead:
`-e EHRBASE_URL=http://ehrbase:8080`. Add `-e EHRBASE_USER=… -e EHRBASE_PASSWORD=…`
for an EHRbase with basic auth ([EHRbase credentials](#ehrbase-credentials)).
The container won't start if the credentials are set inconsistently, or if
`EHRBASE_URL` has a path; the dev server checks the same when it starts.

Every response carries a strict Content Security Policy: the page may load
scripts, styles, fonts and images from its own origin only, and fetch from
nowhere else (`connect-src 'self'`). The app makes no other requests anyway
(no CDN, web fonts or analytics); the policy makes the browser enforce that,
so a dependency that starts calling out is blocked. It doesn't stop a script
from navigating the whole page elsewhere; that needs trusted code. It also sends
`nosniff`, `no-referrer` and `frame-ancestors 'none'`. The headers are in
`nginx/default.conf.template`; the dev server doesn't send them, because Vite's
hot reload needs inline scripts. Hosting `dist/` elsewhere? Copy them.

## Layout

- `src/App.tsx` – sidebar navigation, top bar (breadcrumbs, theme toggle); the browse and AQL views stay mounted and remember their state
- `src/index.css` – design tokens (colours, radii, fonts) for light and dark mode
- `src/api/ehrbase.ts` – typed fetch wrapper for the openEHR REST API
- `src/api/browse.ts` – AQL-backed React Query hooks for the browse views (counts aggregated client-side)
- `src/lib/route.ts` – hash routing (`parseHash` / `toHash` / `useHashRoute`)
- `src/lib/webTemplate.ts` – labels and hidden RM attributes from web templates
- `src/lib/flat.ts` – FLAT composition → sections → entries → fields
- `src/lib/fieldTree.ts` – field explorer tree and AQL generation
- `src/lib/format.ts` – date and unit formatting
- `src/views/` – Browse views (overview, templates, patient list, patient, composition, field explorer, breadcrumbs) and the AQL view
- `src/components/ui/` – shadcn/ui-style primitives (button, card, badge, table, alert, …)
- `src/components/` – shared tables, field tree, template list, empty/loading/error states
- `compose.yaml` – one-command demo (EHRbase, Postgres, seed, explorer)
- `scripts/` – bundle URL check and the demo smoke test
- `.github/workflows/` – CI (lint, build, URL check, demo smoke test) and the tagged image release
- `cdr/` – local EHRbase + Postgres (`compose.yaml`), templates and `seed.sh`
- `nginx/default.conf.template` – production server config (rendered with `envsubst` by the nginx image)

## License

MIT – see [LICENSE](LICENSE).
