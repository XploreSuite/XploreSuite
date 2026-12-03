# Deploying XploreSuite

XploreSuite's server is the Stalwart 1.2.2 snapshot in `vendor/stalwart`, built by
`tools/build-server.sh`. It serves mail (SMTP, IMAP, POP3, JMAP), calendars and contacts
(CalDAV, CardDAV, JMAP), files (WebDAV, JMAP) and the web apps (admin UI, Bulwark webmail,
ibis-office) from one binary. This page covers one server and a cluster.

> **Status (2026-12-03): the container files are written against the source but have
> not been run.** The development machine has neither `docker` nor `podman`
> (`which docker podman` finds nothing), so no image was built and neither compose file
> was started. Treat `deploy/` as a reviewed draft: the first real build and start will
> find the remaining mistakes. Everything marked *verified in source* below was checked
> by reading the code at the given path, not by running it.

Files:

| Path | What it is |
|---|---|
| `deploy/Containerfile` | Two-stage image build; `PROFILE=single` or `PROFILE=cluster` |
| `.containerignore`, `deploy/Containerfile.dockerignore` | Build-context allow-list (podman / docker) |
| `deploy/compose.single.yml` | One server, embedded RocksDB, one volume |
| `deploy/single/config.json` | Optional pre-written RocksDB data-store file (skips the wizard) |
| `deploy/compose.cluster.yml` | 3 nodes + PostgreSQL + Garage (S3) + Valkey + NATS + Caddy |
| `deploy/cluster.env.example` | Placeholder secrets for the cluster; copy to `deploy/cluster.env` |
| `deploy/cluster/config.json` | Data-store file every cluster node reads (PostgreSQL) |
| `deploy/cluster/Caddyfile` | HTTPS load balancer in front of the nodes |
| `deploy/cluster/nats.conf`, `deploy/cluster/garage.toml` | Coordinator and S3 service config |

## How Stalwart 1.2 is configured (read this first)

Stalwart 1.2 no longer has a big TOML config. The file passed with `--config` holds
**only the data-store connection**: it is one serialized `DataStore` object
(`crates/store/src/registry/local.rs`, `parse_data_store`; schema in
`crates/registry/src/schema/structs.rs`, `enum DataStore`, tagged by `"@type"`:
`RocksDb`, `Sqlite`, `FoundationDb`, `PostgreSql`, `MySql`). Every other setting
(listeners, domains, blob store, in-memory store, coordinator, cluster roles, TLS, ...) is
a *registry object* stored inside that data store and edited through the admin UI or the
JMAP registry API (`x:<Object>/get|set`, capability `urn:stalwart:jmap`).

Start-up (`crates/common/src/manager/boot.rs`, `crates/store/src/build/registry.rs`):

- **No config file at the given path** -> *bootstrap mode*: the data store is an
  in-memory placeholder, only the setup port (default 8080) is open, and the setup
  wizard (`x:Bootstrap`, `crates/jmap/src/registry/mapping/bootstrap.rs`) asks for the
  data, blob, search and in-memory stores, then writes the config file. If
  `STALWART_RECOVERY_ADMIN` is not set, a one-time admin password is printed to stderr.
- **Config file present** -> normal start. An empty database is initialised (tables
  created, safe defaults such as the default listeners inserted by
  `crates/common/src/manager/defaults.rs`), but no wizard runs and no admin account
  exists, so the first login needs `STALWART_RECOVERY_ADMIN`.

Environment variables the server reads (all *verified in source*):

| Variable | Effect | Source |
|---|---|---|
| `CONFIG_PATH` | Alternative to `--config` | `crates/common/src/manager/boot.rs` |
| `STALWART_HOSTNAME` | Node name; default is the OS hostname | `crates/store/src/registry/local.rs` |
| `STALWART_PUBLIC_URL` | Base URL in JMAP sessions / OAuth metadata | same |
| `STALWART_HTTPS_PORT` | If no public URL: `https://<hostname>:<port>` | same |
| `STALWART_RECOVERY_ADMIN` | `user:password` admin that bypasses 2FA (warns outside recovery mode) | same, `crates/store/src/build/registry.rs` |
| `STALWART_RECOVERY_MODE` | `1`/`true`: start only the recovery port | `crates/store/src/registry/local.rs` |
| `STALWART_RECOVERY_MODE_PORT`, `STALWART_RECOVERY_MODE_BIND` | Setup/recovery listener (default `[::]:8080`) | `crates/common/src/config/server/listener.rs` |
| `STALWART_RECOVERY_MODE_LOG_LEVEL` | Log level in recovery mode | `crates/common/src/config/telemetry.rs` |
| `STALWART_ROLE` | Name of a `ClusterRole` registry object for this node | `crates/store/src/registry/local.rs`, `crates/store/src/registry/bootstrap.rs` |
| `STALWART_PUSH_SHARD` | 1-based push-notification shard of this node | `crates/store/src/registry/local.rs` |
| `STALWART_UPDATE_ROLE_PERMISSIONS` | `1`: refresh built-in role permissions on start | same |
| `RUN_AS_USER`, `RUN_AS_GROUP` | Drop root after binding ports (unused here: the image runs as UID 2000) | `crates/common/src/network/listen.rs` |

Secrets inside registry objects and the config file can point at environment variables
instead of holding the value: `SecretKeyOptional` / `PublicStringOptional` accept
`{"@type":"EnvironmentVariable","variableName":"..."}` or `{"@type":"File","filePath":"..."}`
(`crates/registry/src/schema/structs.rs`, resolved in `crates/registry/src/utils/secret.rs`).
The deploy files use this so no password is written into `config.json` or the registry,
except where a field is a plain string (the Redis/Valkey URL, see below).

## Building

Build profiles (`tools/build-server.sh --print-features --profile <p>`):

| Profile | Cargo features |
|---|---|
| `single` | `rocks keep exchange` |
| `cluster` | `rocks keep exchange postgres s3 redis nats foundationdb` |

Without containers (macOS or Linux, needs a Rust toolchain plus clang/libclang):

```sh
tools/build-server.sh --profile single     # prints the binary path last
tools/build-server.sh --profile cluster --target-dir build/target-cluster
```

Container image (run from the repository root; the context must be the root):

```sh
podman build --format docker -f deploy/Containerfile --build-arg PROFILE=single  -t xploresuite-server:single  .
podman build --format docker -f deploy/Containerfile --build-arg PROFILE=cluster -t xploresuite-server:cluster .
# docker works the same:  docker build -f deploy/Containerfile --build-arg PROFILE=cluster -t xploresuite-server:cluster .
```

- `--format docker` keeps the `HEALTHCHECK`; podman's default OCI format drops it (the
  compose files repeat the health check, so they work either way).
- Base images: `docker.io/library/rust:1.100.1-slim-trixie` (same rustc as the dev
  machine; the sources use edition 2024 and let-chains) and
  `docker.io/library/debian:13.8-slim`. Both are build args (`RUST_IMAGE`,
  `RUNTIME_IMAGE`); pin them by digest (`...@sha256:...`) for reproducible release builds.
- Build packages are upstream's (`vendor/stalwart/Dockerfile`): `build-essential` and
  `libclang-19-dev` (bindgen for RocksDB). Upstream builds on Debian trixie, so the image
  does too (libclang 19 is not in bookworm).
- The build runs `tools/build-server.sh --profile $PROFILE --target-dir /build/target -- --locked`
  with cache mounts for the cargo registry and target directory. It fetches crates and
  the git dependencies listed in `vendor/stalwart/Cargo.toml` (`[patch.crates-io]`
  hickory-dns fork): **build-time network only**.
- The image builds for the build host's CPU architecture; there is no cross build.
- The build context is cut to `tools/build-server.sh` and `vendor/stalwart` by the
  root `.containerignore` (podman/buildah) and `deploy/Containerfile.dockerignore`
  (docker BuildKit). Without them the whole `build/` directory would be sent.

The runtime image:

- Runs as UID/GID 2000 (`xploresuite`), never root. The binary has
  `cap_net_bind_service` so it can bind 25/443/465/993 without root. With rootless
  podman, publishing host ports below 1024 also needs
  `sysctl net.ipv4.ip_unprivileged_port_start=25` (or lower) on the host.
- Binary: `/usr/local/bin/xploresuite-server`. Data volume: `/var/lib/xploresuite`
  (`data/` RocksDB, `log/`, `tmp/`). `/var/lib/stalwart` and `/var/log/stalwart` are
  symlinks into the volume because the setup wizard proposes those upstream paths.
  With a **bind mount** instead of a named volume, create `data/`, `log/` and `tmp/`
  yourself, owned by 2000:2000.
- Packages: `ca-certificates` only (`libcap2-bin` is removed after `setcap`). No curl,
  no tini: the server handles SIGTERM/SIGINT itself (`crates/utils/src/signal.rs`).
- Default command: `--config /var/lib/xploresuite/config.json` (single node; the wizard
  writes that file into the volume).
- Health check: bash's `/dev/tcp` sends `GET /healthz/live` to `127.0.0.1:8080` and expects
  `200`. `/healthz/ready` additionally checks the data store
  (`crates/http/src/request.rs`); Caddy uses that one.
- Exposed ports: 25, 465, 587, 143, 993, 110, 995, 4190, 443, 8080. The listeners created
  by default are smtp 25, submissions 465, imaps 993, pop3s 995, sieve 4190, https 443 and
  http 8080 (`crates/common/src/manager/defaults.rs`); 587, 143 and 110 need a listener
  added in the admin UI first.
- The entrypoint downloads nothing, and neither does the server by default: the admin web
  UI (`embedded://xploresuite-admin`, our `vendor/webui` build), the ASN/Geo tables and the
  spam-filter rules are embedded in the binary (`docs/egress.md`). Build the admin bundle
  first (`tools/build-admin-ui.sh`, writes `build/apps/xploresuite-admin.zip`): the server
  build and the image include it at compile time.

## Single server

```sh
podman build --format docker -f deploy/Containerfile --build-arg PROFILE=single -t xploresuite-server:single .
XPLORESUITE_HOSTNAME=mail.example.com podman compose -f deploy/compose.single.yml up -d
podman compose -f deploy/compose.single.yml logs xploresuite     # one-time admin password
ssh -L 8080:127.0.0.1:8080 you@mail.example.com                  # wizard at http://localhost:8080/admin
```

- First start has no `config.json`, so the wizard runs on port 8080 (published on
  `127.0.0.1` only). Keep the proposed RocksDB path `/var/lib/stalwart/` (it is the
  volume) or enter `/var/lib/xploresuite/data/`. Choose the *Stdout* tracer if you want
  logs in `podman logs` rather than files under `log/`.
- Optional variables: `XPLORESUITE_PUBLIC_URL` (e.g. `https://mail.example.com`),
  `STALWART_RECOVERY_ADMIN=admin:<password>` (pin the first-start admin instead of the
  printed one; remove it afterwards), `XPLORESUITE_IMAGE`.
- Headless install without the wizard: copy `deploy/single/config.json` into the volume
  as `config.json` before the first start (or mount it and pass
  `--config`), and set `STALWART_RECOVERY_ADMIN` for the first login. The file only
  selects RocksDB at `/var/lib/xploresuite/data/`; domain, hostname, DKIM and TLS are then
  set in the admin UI.
- Ports published: 25, 465, 587, 143, 993, 110, 995, 4190, 443 on all addresses, 8080 on
  localhost. TLS for every protocol comes from Stalwart itself (ACME TLS-ALPN-01 on 443
  works because nothing else holds 443).
- Data: everything is in the `xploresuite-data` volume (RocksDB holds mail, blobs,
  search index and the registry).

### DNS resolver (spam filter DNSBLs)

The bundled spam rules query 18 DNS blocklists (Spamhaus, SURBL, URIBL, SpamCop, Barracuda and
others; list in `docs/egress.md` #5) for every inbound message. They stay on by default. Several
of them refuse or answer wrongly for queries that arrive through large public resolvers
(8.8.8.8, 1.1.1.1, 9.9.9.9) and limit free use by volume. Run a local recursive resolver on
the mail host (Unbound or similar, listening on 127.0.0.1) and point Stalwart at it: the
default resolver setting is `System` (the host's `/etc/resolv.conf`, so make that list
`127.0.0.1` only), or choose `Custom` with `127.0.0.1` port 53 in the admin UI (registry
type `DnsResolver`). Do not pick the `Cloudflare`, `Quad9` or `Google` presets on a mail
server. The lists then see your server's own address. A list you cannot use can be turned
off in the spam-filter DNSBL settings of the admin UI.

### Backups (single server)

- **Scheduled, built in:** the `DataRetention` settings object has `backupTarget`
  (`FileSystem` with a `path`, or `S3`), `backupSchedule`, `backupCompression`,
  `backupEncryptionKey` and `backupVerify` (`crates/registry/src/schema/structs.rs`). Set a
  path inside a second mounted volume or an S3 bucket, then copy that off the host.
- **Restore:** stop the service, then run the image once with
  `--config /var/lib/xploresuite/config.json --restore-backup <dir>` (plus
  `--backup-name`, `--backup-key-file`, `--force` as needed; `crates/common/src/manager/boot.rs`).
- **Cold copy:** stop the container and copy the volume. Do not copy a running RocksDB.
- `--export <dir>` / `--import <dir>` dump and load all store data (same file).

## Cluster

### Topology

```
                 users / mail clients
                         |
        HTTPS 443 -------+------- SMTP 25/465/587, IMAP 993/143, POP3, Sieve 4190
            |                              (raw TCP: DNS round robin, MX records,
            v                               or a TCP load balancer; not Caddy)
     +-------------+                                  |
     |   Caddy     |  TLS termination, least_conn,    |
     |  (frontend) |  health check /healthz/ready     |
     +------+------+                                  |
            | HTTP :8080                              |
   +--------+---------+-----------------+             |
   v                  v                 v             v
+-------+         +-------+         +-------+
| node1 |         | node2 |         | node3 |   xploresuite-server (cluster profile)
+---+---+         +---+---+         +---+---+   stateless apart from caches and temp files
    |                 |                 |
    +--------+--------+--------+--------+   backend network (internal)
             |        |        |        |
      PostgreSQL   Garage   Valkey    NATS
      data, dir.,  S3 blob  in-memory  coordinator
      search,      store    store      (pub/sub between nodes)
      registry
```

What holds state:

| Service | Holds | Stalwart object | Verified in source |
|---|---|---|---|
| PostgreSQL | mail metadata, directory, search index, **the registry (all settings)**, node-id leases | `DataStore::PostgreSql` in `config.json`; `SearchStore::Default` = the data store | `crates/registry/src/schema/structs.rs` (`PostgreSqlStore`), `crates/store/src/build/cluster.rs` |
| Garage (S3) | message bodies, attachments, files | `BlobStore::S3` (registry singleton) | `crates/store/src/build/blob.rs`, `crates/store/src/backend/s3/mod.rs` (path-style URLs) |
| Valkey | rate limits, distributed locks, short-lived state | `InMemoryStore::Redis` (registry singleton) | `crates/store/src/build/memory.rs` |
| NATS | nothing durable: cache invalidation and events between nodes | `Coordinator::Nats` (registry singleton) | `crates/coordinator/src/bootstrap.rs` |

The nodes are interchangeable; each keeps only caches, temp files and unpacked web-app
bundles in its own small volume. Node ids are not configured: each node leases one from
the data store under its `STALWART_HOSTNAME`, so **every node needs a unique
`STALWART_HOSTNAME`** (`crates/store/src/build/cluster.rs`; stale leases expire after an
hour, dead ones after a day).

Rules found in the source that shape the setup:

- A coordinator needs a shared in-memory store: with `InMemoryStore::Default` (local
  memory) and any coordinator other than `Disabled`, start-up fails with "The local
  in-memory store cannot be used when a cluster coordinator is configured"
  (`crates/store/src/build/memory.rs`). PostgreSQL cannot be the in-memory store; the
  options are Redis (`Redis`, `RedisCluster`, `RedisSentinel`) or Stalwart `Keep`. The
  compose file uses Valkey (BSD-licensed, Redis protocol).
- `Coordinator` defaults to `Disabled` (`crates/registry/src/schema/structs_impl.rs`).
  Nodes running without a coordinator do not see each other's cache invalidations, so do
  not run more than one node until the coordinator is set.
- `BlobStore` defaults to `Default` (blobs in the data store). Switch to S3 **before any
  mail arrives**: blobs already written to PostgreSQL are not moved.
- These singletons are read when the node boots (`Storage::parse` in
  `crates/common/src/manager/boot.rs`), so restart nodes after changing them.

### Cluster: what is and is not in a file

`deploy/cluster/config.json` holds the PostgreSQL connection (keys `host`, `port`,
`database`, `authUsername`, `authSecret`, `useTls`, `poolMaxConnections`; all from
`PostgreSqlStore` in `crates/registry/src/schema/structs.rs`; the password comes from
the environment variable `XPLORESUITE_POSTGRES_PASSWORD`). That is all a Stalwart 1.2 node
reads from disk.

**The blob store, in-memory store, coordinator, cluster roles, HTTP proxy settings,
domains, TLS certificates and the permanent admin cannot be put in a file in this
source tree.** They are registry objects in PostgreSQL and must be set once, after node1
first starts, in the admin UI or with `x:<Object>/set` calls on `/jmap`. Because they live
in the shared database, they apply to every node. (The other route, the setup wizard,
only covers data/blob/search/in-memory stores, not the coordinator or roles, and only runs
when no config file exists.) The keys to enter are listed in step 4 below; they are the
serde names from `crates/registry/src/schema/structs.rs`.

### Cluster: first start

1. **Image and secrets**

   ```sh
   podman build --format docker -f deploy/Containerfile --build-arg PROFILE=cluster -t xploresuite-server:cluster .
   cp deploy/cluster.env.example deploy/cluster.env && chmod 600 deploy/cluster.env
   # replace every CHANGE_ME (commands are in the file), set XPLORESUITE_PUBLIC_HOST
   ```

2. **Start the stores, node1 and Caddy** (node2/node3 are held back by the `scale-out`
   profile):

   ```sh
   podman compose --env-file deploy/cluster.env -f deploy/compose.cluster.yml up -d
   ```

   node1 creates the tables in PostgreSQL and inserts the default listeners.

3. **Prepare the Garage bucket** (one time; the Garage image has no shell, so run the
   binary through `exec`, and use the key id/secret from `cluster.env`):

   ```sh
   C="podman compose --env-file deploy/cluster.env -f deploy/compose.cluster.yml exec garage /garage"
   $C status                                          # shows the node id
   $C layout assign -z dc1 -c 100G <node-id>
   $C layout apply --version 1
   $C bucket create xploresuite-blobs
   $C key import --yes -n xploresuite <S3_ACCESS_KEY_ID> <S3_SECRET_KEY>
   $C bucket allow --read --write --owner xploresuite-blobs --key xploresuite
   ```

4. **Configure the shared objects on node1.** Log in at
   `https://<XPLORESUITE_PUBLIC_HOST>/admin` with the `STALWART_RECOVERY_ADMIN` account
   and set, in this order:

   | Object | Variant (`@type`) | Keys |
   |---|---|---|
   | In-memory store | `Redis` | `url`: `redis://:<VALKEY_PASSWORD>@valkey:6379` (a plain string field: the Valkey password is stored in the registry) |
   | Blob store | `S3` | `region`: `{"@type":"Custom","url":"http://garage:3900","region":"garage"}`; `bucket`: `xploresuite-blobs`; `accessKeyId`: `{"@type":"EnvironmentVariable","variableName":"XPLORESUITE_S3_ACCESS_KEY_ID"}`; `secretKey`: `{"@type":"EnvironmentVariable","variableName":"XPLORESUITE_S3_SECRET_KEY"}` |
   | Coordinator | `Nats` | `hosts`: `["nats:4222"]`; `authUsername`: `stalwart`; `authSecret`: `{"@type":"EnvironmentVariable","variableName":"XPLORESUITE_NATS_PASSWORD"}` |
   | Http | (settings) | `clientIpSource`: `xForwardedFor` so rate limits and logs see the real client behind Caddy (`ClientIpSource` in `crates/registry/src/schema/enums.rs`) |
   | System settings | (settings) | `defaultHostname` = the public host; then create the domain, a permanent admin account, DKIM keys and a TLS certificate (see TLS) |

   Then restart node1 so it builds the new stores and joins NATS:
   `podman compose --env-file deploy/cluster.env -f deploy/compose.cluster.yml restart node1`.
   Its log should show a cluster start-up event with its node id.

   The JMAP route (untested): `POST /jmap` with
   `"using": ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"]`, first
   `["x:Coordinator/get", {}, "0"]` to learn the singleton's id, then
   `["x:Coordinator/set", {"update": {"<id>": {...keys above...}}}, "1"]`; the same for
   `x:InMemoryStore`, `x:BlobStore` and `x:Http`.

5. **Remove the recovery admin and scale out:** empty `STALWART_RECOVERY_ADMIN` in
   `cluster.env`, then

   ```sh
   podman compose --env-file deploy/cluster.env -f deploy/compose.cluster.yml --profile scale-out up -d
   ```

   node2 and node3 read the same `config.json`, find the registry in PostgreSQL, lease
   their own node ids and join through NATS. Caddy already lists them and starts sending
   traffic once `/healthz/ready` answers.

### Roles: splitting work across nodes

By default (no `STALWART_ROLE`) every node runs every listener and every background
task. To split them, create `ClusterRole` objects (`name`, `description`, `tasks`,
`listeners`; `crates/registry/src/schema/structs.rs`) and set `NODE1_ROLE`, `NODE2_ROLE`,
`NODE3_ROLE` in `cluster.env` (passed to the nodes as `STALWART_ROLE`). The role must
exist before a node starts with it, otherwise start-up reports
"Cluster role ... not found in registry" (`crates/store/src/registry/bootstrap.rs`).

- `tasks`: `EnableAll`, `DisableAll`, `EnableSome` / `DisableSome` with `taskTypes` from
  `storeMaintenance`, `accountMaintenance`, `metricsCalculate`, `metricsPush`,
  `pushNotifications`, `searchIndexing`, `spamClassifierTraining`, `outboundMta`,
  `taskQueueProcessing`, `taskScheduler` (`ClusterTaskType`,
  `crates/registry/src/schema/enums.rs`).
- `listeners`: `EnableAll`, `DisableAll`, or `EnableSome` / `DisableSome` with
  `listenerIds`.

A typical split: two "frontend" roles (all listeners, `DisableSome` for
`spamClassifierTraining`, `searchIndexing`, `storeMaintenance`) and one "worker" role
that runs every task and only the HTTP listener. `STALWART_PUSH_SHARD` spreads push
notifications across nodes.

### Scaling

- More nodes: copy the `node3` block with a new service name, a new
  `STALWART_HOSTNAME`, its own volume, and add it to the `reverse_proxy` line in
  `deploy/cluster/Caddyfile`. On separate hosts, run the image with the same
  `config.json` and environment; only PostgreSQL, the S3 endpoint, Valkey and NATS
  must be reachable.
- The stores are single instances in the compose file. For production use a
  replicated PostgreSQL (or managed), a 3-node Garage with `replication_factor = 3` (or
  any S3 service), Valkey with Sentinel or Cluster (`RedisSentinel` / `RedisCluster`
  variants exist), and a 3-node NATS cluster (`hosts` takes several addresses).

### TLS

- **HTTPS** is terminated by Caddy, which gets a Let's Encrypt certificate for
  `XPLORESUITE_PUBLIC_HOST` (ports 80 and 443 must reach the Caddy host) and talks plain
  HTTP to the nodes on the internal network. With `localhost` it uses its own CA.
- **SMTP/IMAP/POP3/Sieve** connect to the nodes directly, so the nodes need their own
  certificate for the same name. Caddy holds 80 and 443, so Stalwart's ACME cannot use
  TLS-ALPN-01 or HTTP-01 there: use the **DNS-01** challenge (`AcmeChallengeType` has
  `dns01` and `dnsPersist01`, `crates/registry/src/schema/enums.rs`) or upload a
  certificate in the admin UI. Certificates are registry objects, so all nodes share them.

### TCP protocols (SMTP, IMAP, POP3, ManageSieve)

Stock Caddy proxies HTTP only (layer-4 proxying needs the third-party `caddy-l4`
plugin, not used here). The honest simple options:

- **One host (this compose file):** only node1 publishes the mail ports, because a
  host port can be bound once. node2/node3 still serve HTTP through Caddy and run
  background tasks (queue delivery, indexing), but incoming SMTP/IMAP all lands on
  node1; if node1 is down, mail clients are down while webmail still works.
- **One node per host (recommended for real redundancy):** each host publishes the mail
  ports. Use several MX records of equal priority for SMTP (senders retry the next one
  on failure) and several A/AAAA records for the IMAP/submission name (clients pick one;
  DNS round robin is not health-checked).
- **TCP load balancer:** HAProxy (or similar) in `mode tcp` in front of the nodes'
  mail ports, with PROXY protocol so Stalwart sees the client address: add the
  balancer's address to `proxyTrustedNetworks` in system settings (or
  `overrideProxyTrustedNetworks` on a listener; `crates/registry/src/schema/structs.rs`).

### Backups (cluster)

Back up PostgreSQL (`pg_dump` or continuous WAL archiving) and the S3 bucket together;
they reference each other. The built-in scheduled backup (`DataRetention.backupTarget`,
see the single-server section) also works with a PostgreSQL data store and can write to
S3. Valkey and NATS hold no data that needs a backup. Node volumes are disposable.

### FoundationDB

The `cluster` profile includes the `foundationdb` feature, which maps to
`store/foundation-native` (`vendor/stalwart/crates/main/Cargo.toml`): Stalwart's own
pure-Rust client in `crates/fdb`, so the build needs no FoundationDB C library (the C
client is the separate `foundationdb-c` feature, not built). FoundationDB can replace
PostgreSQL as the data store (`DataStore::FoundationDb` with `cluster` = `File`
(cluster-file path) or `Manual`, plus `tls`, `protocol`, `datacenterId`, `machineId` and
transaction limits; `FoundationDbStore` in `crates/registry/src/schema/structs.rs`) and,
through the same backend, as blob or search store. The compose file uses PostgreSQL
because it is simpler to run and back up; a FoundationDB cluster is the option for large
installs and is not part of these files.

## Web app bundles

Web apps are `Application` registry objects with a `resourceUrl` that the server
fetches, unpacks and serves under a URL prefix (`crates/common/src/manager/application.rs`;
bundle limit 100 MiB). `file://` URLs are read from local disk
(`crates/common/src/manager/mod.rs`).

- The admin UI is registered automatically on first start as `embedded://xploresuite-admin`
  and served from the binary; nothing is fetched. Data stores created by an upstream build
  that still point at upstream's GitHub URL are switched to the embedded bundle. For the
  other apps, put the webmail (`build/apps/xploresuite-webmail.zip` from
  `scripts/package-webmail-app.sh`) and the office app (`build/apps/xploresuite-office.zip`
  from `scripts/package-office-app.sh`) in a directory, mount it read-only at
  `/usr/share/xploresuite/apps` (commented example in `deploy/compose.single.yml`) and
  set each Application's `resourceUrl` to `file:///usr/share/xploresuite/apps/<name>.zip`.
  In a cluster, every node needs the same files at that path.
- The image does not bake the bundles in: they are build outputs that are not in git.

## Not tested yet

- No image has been built and no compose file has been started (no container runtime
  on the development machine). Expected first-run risks: base-image tags drifting,
  apt package names, the bash health check under each runtime, Garage's environment
  variables (`GARAGE_RPC_SECRET`, `GARAGE_ADMIN_TOKEN`) and CLI flags, and Caddy's
  handling of node2/node3 while the `scale-out` profile is off.
- MinIO was the first choice for S3, but MinIO no longer publishes container images
  (Docker Hub and quay.io have none), so the compose file uses Garage (AGPL-3.0). Any
  S3-compatible service works with the `Custom` region and path-style URLs.
- The registry keys in step 4 are the serde names from the source; how the admin UI
  labels them was not checked.
