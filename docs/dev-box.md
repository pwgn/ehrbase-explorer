# Dev box

Notes for the maintainer's sandboxed setup: a gVisor container per project
with its own Docker daemon, behind a Caddy reverse proxy. None of this is
needed for normal development; see [CONTRIBUTING.md](../CONTRIBUTING.md).

## The box

Everything runs inside the project container (`proj-ehrbase-explorer`, repo
mounted at `/work`). The container has its own Docker daemon, so the CDR stack
runs there, not on the host. Vite serves the app at
https://ehrbase-explorer.dev.lokalhost.one through the host's Caddy proxy.

```sh
# from the host; drop the `docker exec … bash -c` wrapper when already inside the box
docker exec -u dev proj-ehrbase-explorer bash -c 'cd /work/cdr && docker compose ps'   # CDR status
docker exec -u dev proj-ehrbase-explorer bash -c 'cd /work/cdr && docker compose up -d --wait'

# (re)start the app; logs go to /tmp/vite-box.log in the box
docker exec -u dev proj-ehrbase-explorer bash -c '
  pkill -f "[v]ite --host" ; cd /work &&
  DEV_ALLOWED_HOSTS=ehrbase-explorer.dev.lokalhost.one \
  nohup setsid npm run dev:box > /tmp/vite-box.log 2>&1 < /dev/null &'
```

`dev:box` binds `0.0.0.0:9001` and polls for file changes (`VITE_POLL=1`),
because edits made from the host through the bind mount don't send
file-change events into the gVisor sandbox. `DEV_ALLOWED_HOSTS` lets Vite
answer for the proxy's host name; without it the proxied URL gets `403`.
Vite restarts itself when `vite.config.ts` changes and keeps the environment
it was started with.

## Docker DNS

Docker's embedded DNS (`127.0.0.11`) doesn't answer inside gVisor, so compose
service names don't resolve. `cdr/compose.box.yaml` pins Postgres to a fixed
address and puts it in EHRbase's `/etc/hosts`. Enable it in `cdr/.env`:

```sh
COMPOSE_FILE=compose.yaml:compose.box.yaml
```

The root demo stack needs the same treatment for `scripts/demo-smoke.sh`: an
override that gives `postgres` and `ehrbase` fixed addresses on the `cdr`
network and adds `extra_hosts` to `ehrbase`, `seed` and `explorer`, passed as
`COMPOSE_FILE=compose.yaml:<override> scripts/demo-smoke.sh`.

## One CDR only

`cdr/data/postgres` is a bind mount, and the host sees the same folder through
`/work`. Check `docker ps` both on the host and in the box before starting the
CDR, so two Postgres servers never run on the same data directory.
