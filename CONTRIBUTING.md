# Contributing

Thanks for taking a look. Bug reports, compatibility reports for other EHRbase
versions and small, focused pull requests are all welcome. For a larger change,
open an issue first so we can agree on the approach.

The project's scope is deliberately narrow: a **read-only** explorer with no
outside requests. Changes that write to EHRbase, add a login, or load anything
from another host are unlikely to be accepted; see the README's
[Privacy & network](README.md#privacy--network) section.

## Getting started

You need Node 22 and Docker (or Podman) with Compose v2.

```sh
npm install
(cd cdr && cp -n .env.example .env && docker compose up -d --wait && ./seed.sh)
npm run dev       # http://localhost:9001
```

Before opening a pull request:

```sh
npm run lint
npm run build        # runs the type check
npm test             # unit tests (Vitest)
npm run check:urls   # dist/ may name only allowlisted hosts
scripts/demo-smoke.sh   # optional: CI runs it; builds the demo stack from nothing (~4 min)
```

Add a line to [CHANGELOG.md](CHANGELOG.md) under *Unreleased* for anything a
user would notice.

## Local CDR

`cdr/compose.yaml` runs EHRbase 2.24.0 and its Postgres, with EHRbase published
on `127.0.0.1:8081` only. Data lives in `cdr/data/<service>`, and the DB
passwords come from `cdr/.env` (git-ignored).

```sh
cd cdr
cp -n .env.example .env            # then set real passwords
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

The stack can also run with basic auth, to try the proxy's credentials; see
`cdr/.env.example`.

To start from nothing, remove the data directory as well; `down -v` doesn't
touch bind mounts, and the files belong to the Postgres container's user:

```sh
docker compose down -v
docker run --rm -v "$PWD/data:/data" ehrbase/ehrbase-v2-postgres:16.2 sh -c 'rm -rf /data/*'
```

> **Run the CDR in one place only.** `cdr/data/postgres` is a bind mount, so a
> second `docker compose up` from another Docker daemon that sees the same
> folder (e.g. the host and a dev container that mounts the repo) starts a
> second Postgres on the same data directory. The two don't detect each other
> across containers, and that can corrupt the database.

## Dev server

The dev server proxies the read-only part of `/ehrbase/*` to EHRbase, with the
same rules and credentials as the container (see the README). Override the
target with `EHRBASE_URL`, e.g. `EHRBASE_URL=http://localhost:8080 npm run dev`.

It binds `127.0.0.1`. `npm run dev:box` binds `0.0.0.0` and polls for file
changes, for running inside a container or VM; Vite then answers only for
localhost, IP addresses and the host names in `DEV_ALLOWED_HOSTS`
(comma-separated), e.g. `DEV_ALLOWED_HOSTS=explorer.example.test npm run dev:box`.
Only do this behind something that controls who can reach it: the dev server
has no login either. [docs/dev-box.md](docs/dev-box.md) is the maintainer's
sandbox setup.

The dev server doesn't send the container's CSP headers, because Vite's hot
reload needs inline scripts. Check CSP-related changes against the container.

Without Node on the host, npm can run in a container; `--network=host` lets the
Vite proxy reach EHRbase on `localhost`:

```sh
alias npm='podman run --rm -it --userns=keep-id --network=host -v "$PWD":/work:Z -w /work -e npm_config_cache=/tmp/npm docker.io/library/node:22 npm'
# or with Docker
alias npm='docker run --rm -it --network=host -v "$PWD":/work -w /work -u "$(id -u):$(id -g)" -e npm_config_cache=/tmp/npm docker.io/library/node:22 npm'
```

## Conventions

**Code changes** hot-reload; nothing to restart.

**Tests:** the pure logic in `src/lib/` (routing, field tree and AQL, FLAT
rendering, formatting) has unit tests next to it; `npm run test:watch` reruns
them as you edit. Add or update a test with any change there. Fixtures come
from the `cdr/` seed data, never from real records.

**Dependencies:** after `npm install` or a `package.json` change, restart Vite
(stop and rerun `npm run dev`). It pre-bundles dependencies at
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

**EHRbase / Postgres:** bump the image tags in `cdr/compose.yaml` and the root `compose.yaml` (and the tested version in the README), then
`docker compose up -d --wait` in `cdr/`, wherever the CDR runs. Back up or
reset `cdr/data/` first when the Postgres major version changes. New templates
go in `cdr/templates/` and are uploaded by `seed.sh`.

**The proxy** has two configs that must stay in step:
`nginx/default.conf.template` (container) and the guard in `vite.config.ts`
(dev server). Change both, and extend `scripts/demo-smoke.sh` if the rules change.

**Outside hosts:** `scripts/check-external-urls.mjs` fails the build if `dist/`
names a host outside its short allowlist. A new dependency that trips it needs
a look before it's allowed.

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
- `src/lib/*.test.ts` – unit tests (Vitest); `src/lib/fixtures/` holds web templates and FLAT compositions from the synthetic seed data
- `src/views/` – Browse views (overview, templates, patient list, patient, composition, field explorer, breadcrumbs) and the AQL view
- `src/components/ui/` – shadcn/ui-style primitives (button, card, badge, table, alert, …)
- `src/components/` – shared tables, field tree, template list, empty/loading/error states
- `compose.yaml` – one-command demo (EHRbase, Postgres, seed, explorer)
- `scripts/` – bundle URL check and the demo smoke test
- `.github/workflows/` – CI (lint, build, URL check, demo smoke test) and the tagged image release
- `cdr/` – local EHRbase + Postgres (`compose.yaml`), templates and `seed.sh`
- `nginx/default.conf.template` – production server config (rendered with `envsubst` by the nginx image)
- `docs/` – screenshots and the maintainer's dev box notes

## Releases

Maintainers: move *Unreleased* in CHANGELOG.md to a version heading, bump
`version` in `package.json` (`npm version <x.y.z> --no-git-tag-version`),
merge, then push a `v<x.y.z>` tag. `.github/workflows/release.yml` builds and
pushes the image to GHCR.
