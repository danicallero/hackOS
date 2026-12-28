# Despliegue multi-arquitectura de hackOS

Este directorio contiene un único runtime de Docker Compose para un host ARM64
de staging y un host Linux/x86_64 de producción. El build publica
`linux/amd64` y `linux/arm64`; los hosts sólo
descargan imágenes y nunca compilan el repositorio durante el despliegue.

La definición canónica es [`docker-compose.yml`](./docker-compose.yml). El
stack tiene estos servicios de runtime:

- `postgres`: estado durable de hackOS.
- `valkey`: BullMQ, SSE y contadores efímeros.
- `minio`: almacenamiento S3-compatible durable.
- `migrate`: proceso explícito one-shot de migraciones.
- `api`: Fastify en el puerto interno `3000`.
- `worker`: BullMQ en proceso separado, sin HTTP.
- `web`: Next.js en el puerto interno `3001`.
- `proxy`: Caddy interno que publica los puertos de `api`, `web` y las métricas
  del worker y reparte entre sus réplicas; permite desplegar sin corte
  ([Despliegue sin corte](#despliegue-sin-corte-1327)).
- `render` (optional, off by default): renders campaign pieces, apart from the API
  ([Render worker](#render-worker-optional-1420)).

`minio-init` es un helper one-shot del mismo Compose para crear el bucket, la
cuenta de servicio y la política de logos. No es un servicio de aplicación y
no recibe variables propias del API.

## Red e ingress

Compose crea la red bridge interna `private` y una red de salida `egress`. Los
servicios de estado PostgreSQL y Valkey sólo están en `private`; MinIO usa
`private` y puede unirse al ingress opcional para servir la API S3. API y worker
usan las redes necesarias para resolver (`postgres:5432`, `valkey:6379`,
`minio:9000`) y acceder a proveedores externos. `web` sólo necesita `egress`.
`proxy` está en `egress` y localiza allí las réplicas por los alias
`api-replicas`, `web-replicas` y `worker-replicas`.
`render`, when enabled, is alone on its own `internal` network.
Por defecto todas las redes son del proyecto; el perfil opcional de ingress
compartido se describe más abajo.

Se publican dos puertos HTTP, el de métricas del worker y un puerto S3 del
host. Los tres primeros pertenecen a `proxy`, nunca a las réplicas, para que
una réplica nueva y la anterior puedan convivir durante un despliegue. En producción el proxy
está en otro LXC, por lo que la configuración canónica usa `0.0.0.0`; si el
proxy comparte host, se puede fijar `PUBLISH_BIND_ADDRESS=127.0.0.1`.

| Servicio | Puerto del contenedor | Publicación | Uso |
|---|---:|---|---|
| `proxy` → `api` | `3000` | `${PUBLISH_BIND_ADDRESS}:${API_PUBLISH_PORT}:3000` | Proxy → HTTP + SSE |
| `proxy` → `web` | `3001` | `${PUBLISH_BIND_ADDRESS}:${WEB_PUBLISH_PORT}:3001` | Proxy → Next.js |
| `proxy` → `worker` | `9464` | `${PUBLISH_BIND_ADDRESS}:${WORKER_METRICS_PUBLISH_PORT}:9464` | Prometheus |
| `minio` | `9000` | `${PUBLISH_BIND_ADDRESS}:${S3_PUBLISH_PORT}:9000` | Proxy → S3 API |

PostgreSQL y Valkey no tienen `ports:`. La consola MinIO también queda apagada
y no se publica. Caddy termina TLS y puede usar, por ejemplo, la IP Incus del
LXC `hackos`:

```caddyfile
api.hackudc.com {
    reverse_proxy <ip-incus-del-lxc-hackos>:3000
}

os.hackudc.com {
    reverse_proxy <ip-incus-del-lxc-hackos>:3001
}

s3.hackudc.com {
    # Public objects (company logos, any future public prefix) are for browsers, never search engines.
    header X-Robots-Tag "noindex, nofollow, noimageindex"
    respond /robots.txt "User-agent: *\nDisallow: /\n" 200
    @public-logos {
        path /hackos/enterprises /hackos/enterprises/*
        method GET HEAD
    }
    handle @public-logos {
        header Content-Security-Policy "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:"
        header X-Content-Type-Options "nosniff"
        reverse_proxy <ip-incus-del-lxc-hackos>:9000
    }
    respond 403
}
```

Estas cabeceras restringen contenido activo en SVG, incluidos los subidos
anteriormente; deben aplicarse en el Caddy real, ya que modificar este ejemplo
no cambia el proxy desplegado.

Las tres rutas no deben indexarse: `api` y `os` ya envían `X-Robots-Tag: noindex` y `/robots.txt` (Disallow total); el host S3 lo añade Caddy como arriba, porque MinIO no lo hace: vale para cualquier prefijo público de ese host (hoy los logos de empresa; fotos y CV pasan por el API).

La tercera ruta sólo puede apuntar a la API S3 de MinIO, nunca a la consola
(9001), y debe permitir únicamente `/hackos/enterprises/`. `S3_PUBLIC_URL` no
crea el registro DNS ni la ruta en Caddy.
El acceso anónimo se limita al prefijo `enterprises/`; las subidas bajo
`uploads/` y `profiles/` (fotos de cuenta y CV del directorio) siguen siendo
privadas y pasan por el API.

Los valores de `API_DOMAIN`, `WEB_DOMAIN` y `CORS_ORIGINS` deben corresponder
con esos hosts. `API_DOMAIN` y `WEB_DOMAIN` son nombres sin `https://`.

### App links de etiquetas de empresa (#935)

Las etiquetas NFC y los QR de empresa llevan `https://${WEB_DOMAIN}/s/<código>`.
`web` sirve los dos ficheros que permiten abrir ese enlace en la app:

- `/.well-known/apple-app-site-association` es estático
  (`apps/web/public/.well-known/`, equipo `P88YRBYY9T`, `applinks` para `/s/*`
  y `webcredentials`). Un cambio de dominio, equipo o bundle ID exige editarlo
  y una nueva build nativa (`EXPO_PUBLIC_EVENT_WEBSITE_URL`).
- `/.well-known/assetlinks.json` se genera con `ANDROID_APP_CERT_SHA256`:
  las huellas SHA-256 de la clave de subida y de la clave de firma de Play
  (Play Console → Integridad de la app). Sin ellas el fichero no lista apps y
  Android abre la página web `/s/<código>`, que también recoge la empresa.
  La app de producción (`com.hackudc.os`) también declara
  `delegate_permission/common.get_login_creds` para compartir credenciales;
  el paquete debug solo declara apertura de enlaces.

Para `os.hackudc.com`, la huella de firma facilitada por Play Console es:

```dotenv
ANDROID_APP_CERT_SHA256=B8:37:E8:30:74:CB:05:5C:1D:A8:B9:DC:8D:80:27:D8:24:D6:8B:06:3D:EB:88:05:31:81:56:53:B9:93:A9:FE
```

Configurarla en el `.env` del despliegue (conservar otras huellas válidas,
separadas por comas) y recrear `web` con la nueva imagen. Comprobar que
`https://os.hackudc.com/.well-known/assetlinks.json` devuelve HTTP 200 y contiene
esa huella y ambas relaciones para `com.hackudc.os`; después pulsar
«Turn on credential sharing» en Play Console. El endpoint tiene una caché de
cinco minutos. No sustituirlo por un fichero estático: las otras instalaciones
configuran sus propios certificados.

El dominio de la web (`WEB_DOMAIN`, que el API usa como `WEB_URL`) debe ser el
mismo que `EXPO_PUBLIC_EVENT_WEBSITE_URL` de la app.

### Optional shared ingress network

The normal profile uses a Compose-owned `edge` network and the external proxy
reaches the published HTTP ports. A staging host that already has a host-level
tunnel or proxy can instead set `EDGE_NETWORK_NAME` to its existing Docker
network and `EDGE_NETWORK_EXTERNAL=true`. The `proxy` service joins that
network with the stable aliases `api` and `web` and listens on `3000` and
`3001`, so a tunnel whose origins are `api:3000` and `web:3001` reaches the
current replicas through it; MinIO also joins it so an explicitly
configured `s3` hostname can route to the S3 API at `minio:9000`. PostgreSQL
and Valkey remain private. This lets a tunnel whose origins are Docker service
names survive every rolling deploy while keeping the database and queue store
off the ingress network. The replicas themselves are never on it, so the
aliases never resolve to two releases at once.

Do not enable this option against an unreviewed shared network.

## Configuración y secretos

Producción mantiene un único fichero plano fuera del repositorio:

| Fichero | Contenido | Plantilla |
|---|---|---|
| `/etc/hackos/hackos.env` (`0600`) | Toda la configuración y los secretos del runtime: imagen, dominios, puertos, credenciales, correo, backups S3, fixtures y material Wallet. | [`deploy/.env.example`](./.env.example) |

No se debe duplicar una clave. La plantilla contiene nombres y valores de
ejemplo, nunca secretos reales; el fichero real se crea y edita fuera del
repositorio.

Staging conserva la pareja `/etc/hackos/hackos.env` +
`/etc/hackos/hackos.secrets`; el segundo fichero tiene precedencia y debe tener
permisos `0600`. Usa [`.staging.env.example`](./.staging.env.example) y
[`.secrets.example`](./.secrets.example) como plantillas. No se acepta un
fichero de secretos sin configuración, no se busca `.env` junto al Compose y no
se mantienen plantillas duplicadas por instancia.

Uso canónico en producción:

```sh
CONFIG=/etc/hackos/hackos.env
COMPOSE="docker compose --env-file $CONFIG -f deploy/docker-compose.yml"

./deploy/scripts/check-env.sh "$CONFIG"
$COMPOSE config >/dev/null
```

En staging, conserva los dos ficheros:

```sh
CONFIG=/etc/hackos/hackos.env
SECRETS=/etc/hackos/hackos.secrets
COMPOSE="docker compose --env-file $CONFIG --env-file $SECRETS -f deploy/docker-compose.yml"

./deploy/scripts/check-env.sh "$CONFIG" "$SECRETS"
$COMPOSE config >/dev/null
```

El fichero combinado debe contener, como mínimo, estas claves:

```text
POSTGRES_PASSWORD
VALKEY_PASSWORD
MINIO_ROOT_PASSWORD
BETTER_AUTH_SECRET
S3_SECRET_KEY
```

`BETTER_AUTH_SECRET` debe tener al menos 32 caracteres aleatorios
(`openssl rand -base64 32`): `check-env.sh` lo comprueba y el API no arranca en
producción con un valor corto o de ejemplo (#537).

`POSTGRES_USER`, `POSTGRES_DB`, `MINIO_ROOT_USER` y `S3_ACCESS_KEY` son
identificadores de configuración. En producción, las contraseñas también viven
en el fichero único; en staging permanecen en `hackos.secrets`.

Para correo, `MAIL_PROVIDER=smtp` requiere `SMTP_HOST`. En producción, el
modo por defecto es STARTTLS en 587 y `SMTP_REQUIRE_TLS=true` rechaza una
conexión sin cifrar. Para un relay SMTPS, usa `SMTP_PORT=465` y
`SMTP_SECURE=true`. Se puede usar Amazon SES a través de su endpoint SMTP;
si el relay se alcanza por una IP privada, configura `SMTP_TLS_SERVERNAME`
con el nombre incluido en su certificado para conservar la verificación TLS.
`SMTP_USER` y `SMTP_PASS` se guardan en el fichero combinado cuando el relay
requiere autenticación. Las
claves de firma de Apple/Google son opcionales, pero cada bloque configurado
debe estar completo. `check-env.sh` no imprime valores secretos.

`MAIL_SES_EVENTS_TOPIC_ARN` es opcional y necesita `MAIL_SES_CONFIGURATION_SET`: con él, hackOS
recibe de Amazon SES las entregas, los rebotes y las quejas. Ver
[email-ses](../docs/email-ses.md#9-resultados-de-las-campañas).

La integración con GitHub es opcional: `GITHUB_APP_ID`, `GITHUB_APP_SLUG`,
`GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY_PEM`
(PEM o su base64) y `GITHUB_WEBHOOK_SECRET` se configuran juntas (los tres
últimos son secretos) y solo las recibe `api`. Ver
[GitHub activity](../docs/github-activity.md).

La publicación en redes sociales (#1420) es opcional: `ZERNIO_API_KEY` y
`ZERNIO_PROFILE_ID` van juntas, y `ZERNIO_WEBHOOK_SECRET` necesita las dos. La
clave y el secreto del webhook son secretos (en staging van en
`hackos.secrets`) y los reciben `api` y `worker`, que es quien publica. Cada entorno usa su propio perfil de
Zernio, llamado exactamente como su `WEB_DOMAIN`, y una clave limitada a ese
perfil: con los valores de otro entorno, hackOS se niega a publicar. Ver
[Social provider](../docs/campaigns/social-provider.md).

Discord (#1420) es opcional: `DISCORD_BOT_TOKEN` es secreto (en staging va en
`hackos.secrets`) y lo reciben `api` y `worker`. Cada entorno usa su propio bot,
que solo está en su servidor. `DISCORD_CLIENT_SECRET`, secreto y de la misma
aplicación, solo hace falta para dar roles a sponsors y organizadores. Ver [Discord](../docs/campaigns/discord.md).

Las Live Activities (#966) son opcionales: `APNS_KEY_ID` y `APNS_AUTH_KEY_P8`
(base64 del fichero `.p8`, secreto; en staging va en `hackos.secrets`) se
configuran juntas y requieren `APPLE_TEAM_IDENTIFIER`. `APNS_BUNDLE_ID`
(por defecto `com.hackudc.os`), `LIVE_ACTIVITY_LEAD_MINUTES` (por defecto
`15`; valor inicial del ajuste del evento, que lo sobrescribe), `LIVE_ACTIVITY_DEADLINE_LEAD_MINUTES` (por defecto `180`; solo se
aplica si no hay inicio del hacking),
`LIVE_ACTIVITY_ACCREDITATION_LEAD_MINUTES` (por defecto `60`) y
`LIVE_ACTIVITY_ACCREDITATION_TAIL_MINUTES` (por defecto `60`) son
configuración no secreta y solo el valor por defecto: cada una puede
sobrescribirse desde los ajustes del evento sin redesplegar, y borrar la
sobrescritura devuelve este valor. Sin clave, el worker sigue enviando las
Live Updates de Android y omite iOS con un aviso. Alta de la clave y
credenciales EAS: [docs/live-activities.md](../docs/live-activities.md).

Los backups opcionales en AWS S3 usan `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET` y
`BACKUP_S3_PREFIX`, y `BACKUP_S3_ACCESS_KEY_ID`/`BACKUP_S3_SECRET_ACCESS_KEY` en el fichero
combinado. El helper exige
`BACKUPS_ENABLED=true` antes de transmitir nada.

La pareja `MINIO_ROOT_*` sólo se entrega a `minio` y `minio-init`. El helper
`minio-init` usa además `S3_ACCESS_KEY`/`S3_SECRET_KEY` para crear, de forma
idempotente, la cuenta de aplicación y una política limitada al bucket. Esas
credenciales S3 sólo se entregan después a `api` y `worker`; nunca son la
cuenta root de MinIO ni llegan a `web` o `migrate`.

### Safely changing environment values

The operator shell never prints environment values. Use `sudoedit`, validate,
then explicitly recreate affected services:

```sh
sudoedit /etc/hackos/hackos.env
/opt/hackos/check-env.sh /etc/hackos/hackos.env
```

`check-env.sh` validates keys, domains, tags, credential blocks, and permissions
without printing secret values:

```sh
docker compose --env-file /etc/hackos/hackos.env \
  -f /opt/hackos/docker-compose.yml \
  up -d --no-build --force-recreate --wait --wait-timeout 120 api worker web
```

En staging, añade el fichero de secretos existente a los dos comandos:

```sh
sudoedit /etc/hackos/hackos.env
sudoedit /etc/hackos/hackos.secrets
/opt/hackos/check-env.sh /etc/hackos/hackos.env /etc/hackos/hackos.secrets
docker compose --env-file /etc/hackos/hackos.env \
  --env-file /etc/hackos/hackos.secrets \
  -f /opt/hackos/docker-compose.yml \
  up -d --no-build --force-recreate --wait --wait-timeout 120 api worker web
```

Never put a secret in a command, CI log, Compose output, or repository file.
The secret editor remains an explicit host-permission operation.

`SSE_NAMESPACE` is delivered to both API and worker (default `production`).
Use one value across all replicas/workers and a distinct value for each
staging, load or development environment sharing Valkey. Separate logical
databases isolate keys but do not isolate Pub/Sub. Deploy channel-format or
namespace changes to all API replicas and workers together; see
[broker environment isolation](../docs/realtime-transport.md#broker-environment-isolation-897).

## Variables por servicio

La siguiente matriz es deliberada: no se pasa el entorno completo a cada
contenedor.

| Servicio | Variables que recibe |
|---|---|
| `postgres` | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` |
| `valkey` | `VALKEY_PASSWORD` |
| `minio` | `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_BROWSER=off` |
| `minio-init` | `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET` |
| `migrate` | `NODE_ENV`, `DATABASE_URL`, `BETTER_AUTH_SECRET` |
| `api` | base de datos, Valkey, auth, URLs públicas, remitente del correo, `MAIL_SES_EVENTS_TOPIC_ARN`, almacenamiento, Wallet, Live Activities (APNs), traducción, SSE, drenaje al desplegar, admisión (`REQUEST_ADMISSION_MAX_HOLD_MS`, `REQUEST_ADMISSION_MAX_WAIT_MS`, `REQUEST_ADMISSION_MAX_CONCURRENT`), rate limits, fixtures API-only y `RENDER_WORKER_URL`/`RENDER_SECRET` |
| `worker` | base de datos, Valkey, `SSE_NAMESPACE`, auth/URLs necesarias para enlaces, almacenamiento, correo, Wallet, Live Activities (APNs), `RENDER_WORKER_URL`/`RENDER_SECRET` y tuning del worker |
| `web` | sólo `API_DOMAIN`, `WEB_DOMAIN` y la configuración pública `ANDROID_APP_CERT_SHA256` |
| `proxy` | sólo su configuración de Caddy, con `PROXY_TRUSTED_PROXIES` |
| `render` | only `RENDER_SECRET` and `RENDER_TIMEOUT_SECONDS` |

En particular, `web` nunca recibe secretos; `api` sólo recibe el remitente del
correo (`MAIL_FROM_*`, `MAIL_AUTH_FROM_*`) y el tema de SNS que le cuenta qué pasó con él (`MAIL_SES_EVENTS_TOPIC_ARN`, no es secreto), nunca las credenciales SMTP; y `migrate` no recibe Valkey, S3, correo ni Wallet.

## Imágenes y límites

Las imágenes de aplicación son referencias fijas y completas de GHCR:

```text
ghcr.io/danicallero/hackos-api:${API_IMAGE_TAG}
ghcr.io/danicallero/hackos-web:${WEB_IMAGE_TAG}
ghcr.io/danicallero/hackos-render:${API_IMAGE_TAG}
```

`IMAGE_TAG` es el tag SHA del commit de release y debe ser exactamente
`sha-<40 caracteres hexadecimales en minúscula>`. El script de despliegue lo
usa como tag de la unidad modificada y exporta `API_IMAGE_TAG` y
`WEB_IMAGE_TAG` para que la otra conserve su release anterior. No se acepta
`latest`, un tag de rama ni una referencia de repositorio configurable. El
workflow de CD publica sólo los tags SHA de las imágenes que cambiaron; el
servidor sólo hace pull.

Las imágenes de infraestructura están fijadas por digest de índice
multi-arquitectura en el Compose y no se modifican en el servidor:

```text
postgres@sha256:18cfe3ef5e6815560c98237d6216d1e5119702fb0f3894c8785dd58b8bbe5d73
valkey/valkey@sha256:d2e18f3410b6f616de1417f570fa55261af2898b9c5b2cfb6781ce2373ea43d1
quay.io/minio/minio@sha256:a1ea29fa28355559ef137d71fc570e508a214ec84ff8083e39bc5428980b015e
quay.io/minio/mc@sha256:aead63c77f9db9107f1696fb08ecb0faeda23729cde94b0f663edf4fe09728e3
```

Las imágenes de aplicación son las de GHCR; las de infraestructura conservan
sus registros oficiales, pero todas quedan inmutables por digest.

Los límites de memoria del evento se mantienen como literales, sin variables de
override. La suma de los seis servicios persistentes/de larga duración es
`5 + 2 + 1 + 2 + 2 + 1 = 13 GiB` de RAM declarada, más límites explícitos de
swap por servicio: PostgreSQL recibe 5 GiB de RAM + 1 GiB de swap, Valkey 2 +
1, API/worker 2 + 1 cada uno, MinIO 1 + 1 y web 1 + 1. El swap es un fusible
para picos breves, no capacidad de trabajo sostenida:

| Servicio | Límite |
|---|---:|
| `postgres` | `5g` + `memswap_limit=6g` |
| `valkey` | `2g` + `memswap_limit=3g` |
| `minio` | `1g` + `memswap_limit=2g` |
| `api` | `2g` + `memswap_limit=3g` |
| `worker` | `2g` + `memswap_limit=3g` |
| `web` | `1g` + `memswap_limit=2g` |
| `render` (optional, not in the sum) | `2g` + `memswap_limit=3g`, 2 CPUs, 512 processes |

No existen `API_MEM_LIMIT` ni `WEB_MEM_LIMIT` en el contrato de despliegue. El
perfil también fija PostgreSQL en `shared_buffers=1GB`,
`effective_cache_size=4GB`, `work_mem=8MB`, `maintenance_work_mem=256MB` y
`max_connections=100`.

## Qualification pre-evento

La qualification es un stack desechable de prueba de carga antes del evento,
con una base de datos y una instancia Valkey aisladas, cuentas sintéticas y
ningún puerto público. Se levanta sólo para validar una imagen inmutable y se
destruye después de recuperar el artefacto; nunca comparte estado, volumen,
red, secretos o servicios con producción.

Sus límites reflejan exactamente los servicios equivalentes de producción:
`postgres=5g`, `valkey=2g`, `api=2g` y `worker=2g`. El helper `migrate` usa
`512m` y el runner desechable usa `1g`; juntos, los seis servicios de la
qualification declaran 12.5 GiB bajo el presupuesto de qualification de 16
GiB. `deploy/qualification/validate-compose.mjs` falla antes del arranque si
cambia una cifra o si la suma deja de estar bajo el presupuesto.

La carga por defecto redondea el evento a 600 participantes, 35 personas de
staff, 30 representantes de sponsors, 12 salas y 7 colas, 3 de ellas
compartidas. El procedimiento completo, incluido `validation.releaseBudgetPassed`,
está en [`docs/big-event-readiness.md`](../docs/big-event-readiness.md).

## Pool y admission durante el evento

El baseline de producción es `DB_POOL_MAX=24` por proceso: una API y un worker
usan 48 conexiones de pool. Con 12 conexiones operativas reservadas para
migración, mantenimiento, administración y superusuario, el cálculo es
`(1 × 24) + (1 × 24) + 12 = 60 < max_connections=100`. Mantén el valor stock
de `max_connections` y repite el cálculo antes de añadir réplicas o subir el
pool. La admisión acepta `REQUEST_ADMISSION_MAX_CONCURRENT=96` peticiones a la
vez (4 × 24), reserva 24 para trabajo P0/P1, limita la cola pendiente P2/P3 a
`max(16, 24 × 8) = 192` y responde `503` con `Retry-After` a lo que espere más
de `REQUEST_ADMISSION_MAX_WAIT_MS` (10 s). El acceso a Postgres pasa además por
una compuerta de 24 conexiones ordenada por carril que guarda 6 para P0/P1.
Son slots de peticiones finitas, no conexiones SSE ni un slot por miembro del
staff.

### Árbol de decisión de `DB_POOL_MAX`

Observa `hackos_http_request_admission_queue_size`, la tasa de `429` de P2/P3,
`pg_stat_activity`/la cuenta de conexiones, `hackos_db_pool_waiting` y el
estado OOM de los contenedores:

1. Si suben los `429` o la cola P2/P3, pero conexiones, latencia P0/P1 y
   memoria están sanas, conserva 24 si el trabajo es best-effort; para más
   throughput finito, recalcula conexiones y vuelve a ejecutar qualification.
2. Si las conexiones se acercan a 88, aumentan los lock waits o el pool espera,
   no subas `DB_POOL_MAX`: reduce el burst, corrige la consulta/bloqueo o haz
   un cambio de topología revisado.
3. Si Postgres entra en OOM, reduce pool/concurrencia y conserva el límite de
   `max_connections` hasta rehacer el presupuesto de memoria y pasar
   qualification.
4. Si P0/P1 espera mientras P2/P3 es rechazado, conserva 24 y revisa la ruta
   operativa; los slots y conexiones reservados protegen trabajo prioritario de todo
   tráfico P2/P3, incluso usuarios autenticados, pero no preemptan una
   petición ya ejecutándose.

### Cambiar un límite de memoria

Edita el límite del servicio en Compose, recrea sólo ese servicio y verifica su
salud. Si el servicio equivalente existe en qualification, cambia ambas cotas
en el mismo cambio y vuelve a ejecutar el validador:

```sh
# editar deploy/docker-compose.yml (y qualification si corresponde)
docker compose --env-file /etc/hackos/hackos.env \
  -f deploy/docker-compose.yml up -d --force-recreate <service>
docker compose --env-file /etc/hackos/hackos.env \
  -f deploy/docker-compose.yml ps <service>
```

La salida `healthy` es necesaria pero no sustituye la qualification completa.

## Splitting Postgres onto its own host (optional, advanced)

Si las métricas muestran que PostgreSQL es el cuello de botella, separar el
primario requiere una variante de Compose revisada: red privada entre los
hosts, `DATABASE_URL` apuntando al nombre privado del primario, reglas de
firewall mínimas, backups y una prueba de restauración. No se cambia la URL de
un contenedor en ejecución mediante un override ad-hoc. Recalcula el pool y el
presupuesto de memoria del servicio separado, ejecuta qualification contra la
misma topología prevista y documenta el rollback antes del evento.

## CI/CD paths

`.github/workflows/build.yml` clasifica los cambios antes de construir. Las
rutas de `apps/api` construyen sólo `hackos-api`, las de `apps/web` sólo
`hackos-web`, y `packages/shared` o los manifiestos de dependencias construyen
ambas. `hackos-render` is built and released with `hackos-api`, under the same tag,
and `apps/render` counts as an API change. Mobile y documentación no producen imágenes ni disparan un despliegue.
Los archivos de runtime de `deploy/` no producen imágenes, pero en `staging`
disparan un rollout sólo de archivos: se transfieren Compose y los scripts, se
conservan los tags actuales de API/web y no se recrean esos contenedores. Cada
imagen afectada se construye en paralelo en sus `linux/amd64` y `linux/arm64`
nativos, y un job final publica el manifiesto multi-arquitectura
`sha-<commit>`; no se usa QEMU para compilar la imagen ARM.
El mismo workflow se puede lanzar manualmente desde Actions con la selección
`api`, `web` o `both`; en `staging`, esa reconstrucción publica y despliega
automáticamente únicamente las imágenes elegidas.

`.github/workflows/build.yml` calls the reusable
`.github/workflows/deploy-staging-arm64.yml` job after at least one affected
image manifest succeeds on a push to `staging`, or after a runtime deployment
file changes. For the latter, no image manifest is required: the reusable job
receives both API/web flags as false, retains the existing immutable image
tags, and refreshes only the deployment files. For image releases, the job
receives the API/web change flags and recreates only the changed unit; an API change runs
`migrate` and updates `api` + `worker`, while a web-only change updates only
`web`. A merge into `staging` therefore deploys the exact `sha-<40 hex>` image
tags just published without asking GHCR for a nonexistent sibling tag. It does
not use `latest` or race the GHCR publication. The staging job can also be
dispatched manually for an explicit SHA rollback or verification run. It joins the configured private
overlay network with an ephemeral GitHub Actions node, verifies the ARM64 host,
and uses SSH to transfer the Compose file and scripts. The staging environment
supplies the host address, user, and port variables. The repository-level
`STAGING_CD_SSH_PRIVATE_KEY` and `STAGING_CD_SSH_KNOWN_HOSTS` secrets are
dedicated to this workflow and contain only the deployment key and pinned host
key; they are not application secrets. It does not expose SSH through the
public ingress.

`.github/workflows/deploy-incus.yml` runs by manual dispatch after an operator
selects a published SHA, its API/web image set and a `release_action`:
`promote` clears a manual rollback hold, while `rollback` pins production at
that SHA. It passes those partial-release flags to the host script and uses the
protected `production` environment. The protection of both environments must
be configured in GitHub (approval and, where appropriate, branch restrictions);
the workflows do not contain application secrets.

The production job needs an enabled repository-scoped self-hosted runner with
local Incus access. The infrastructure repository provisions it in the
`gh-runner` LXC for `danicallero/hackOS`; an organization runner registered only
at `gpul-org` cannot satisfy this workflow. The staging job uses a GitHub-hosted
runner plus a private overlay network instead.

Production can also avoid that GitHub Actions dependency entirely. The
infrastructure repository installs a five-minute systemd timer in the existing
`hackos` LXC; it checks the latest GitHub Release and the two public GHCR
packages, then invokes `/opt/hackos/incus-deploy.sh` with the exact `sha-<commit>` tag
for whichever unit is available. The interactive production operator shell uses
the same host-local path after the operator confirms a release. Neither path
clones this repository, accepts mutable tags, or bypasses the deployment lock,
migration, backup and healthcheck steps. GitHub Actions remains useful for the
initial file transfer, manual rollback and staging, but it is not required for
normal production rollouts. A successful explicit-SHA rollback writes
`/opt/hackos/.release-policy` with a secret-free hold; the five-minute updater
exits while that hold exists. A successful `latest`/`promote` deployment removes
the hold. A failed deployment is rolled back automatically (below); on production
that rollback also writes a hold at the release that is serving, with
`reason=failed-release:<sha>`, so the updater does not retry the same broken
release every tick. Promote the fixed release explicitly to clear it.

### Failed releases and rollback (#1276)

`incus-deploy.sh` is shared by staging (ARM64 host over SSH) and production
(`hackos` LXC). It records the running API and web tags before changing
anything and applies this order:

1. `migrate` runs first and must succeed; a failing migration aborts the deploy
   while the running API and worker are still untouched.
2. `worker`, `api`, then `web` are replaced one at a time without downtime
   ([Despliegue sin corte](#despliegue-sin-corte-1327)): the new replica must
   become healthy before the old one is stopped. A container that is
   restarting or has exited fails the wait immediately.
3. If a new replica fails, it is removed and the old replica, which never
   stopped, keeps serving. Services already replaced in that run are rolled
   back to their previous tags the same way, from the images already on the
   host (no registry access), and the deployment still exits non-zero.
   `.image-tags` keeps the previous release.

Migrations that already ran stay applied. The runner accepts ledger entries from
a newer release (same baseline lineage) so the previous image can start, which
means each release must keep its schema compatible with the release before it
(expand, then contract). `deploy/test-deploy-rollback.sh` covers these paths and
CI also upgrades a database from the base branch's migrations with the built
`node dist/migrate.js`.

Both workflows check the tag and select the exact commit encoded in
`sha-<commit>`. The production workflow transfers files with `incus file push`
and executes the deployment with `incus exec`; the staging workflow uses the
equivalent SSH transfer on the ARM64 host. The host-local environment files
are validated without printing values, a `flock` lock prevents concurrent
deployments, selected images are pulled with Compose's `always` policy and
their OCI revision label must match the requested commit, the optional S3
backup and `migrate` run only for an API-image change, and healthchecks gate
each changed unit.
Neither workflow decrypts SOPS, receives application secrets from Actions, or
exposes Docker Remote API. Any staging tunnel or proxy remains a separate
ingress service and must be routed to the new published ports when replacing
an existing platform.

The operator shell takes the same host lock before it invokes the deployment
script, then passes its lock ownership through explicitly. This keeps a real
second deployment out while allowing the selected deployment to proceed.

For an operator-run redeploy, the host script can resolve the exact currently
configured immutable tag itself. It also remembers the independent API/web
tags in `/opt/hackos/.image-tags`, so the next partial release cannot roll the
unchanged service back accidentally:

```sh
HACKOS_APP_DIR=/opt/hackos /opt/hackos/incus-deploy.sh staging current
```

This is a convenience for operators; it still reads and validates a
`sha-<commit>` value from `IMAGE_TAG`. It never falls back to `latest` or a
mutable branch tag. The optional third and fourth arguments select whether to
update API and web respectively, for example
`incus-deploy.sh staging sha-<commit> false true` for a web-only update.

The operator shell reads that same state file before every Compose command.
Consequently, `start` and `recreate` keep the independently deployed API and
web image tags; they never revert either service to the legacy `IMAGE_TAG` in
the host environment file. `deploy/test-services-image-tags.sh` is run in CI
to prevent a regression in that release-tag resolution and in accepting the
resolved `sha-<commit>` form used by the interactive latest-release flow.
`deploy/test-shell-syntax.sh` also verifies every deployment shell entry point
with its declared interpreter.

### Rollback

To return to the previous version, dispatch the relevant workflow with the
previous SHA tag from the deployment history and choose
`release_action=rollback`, or use `services.sh production deploy sha-<commit>`.
The workflow selects the exact commit associated with the tag, so Compose and the scripts match that release;
each deployment also keeps a secret-free copy under
`/opt/hackos/releases/<tag>`. Rollback does not automatically reverse database
migrations. The exception is one that needs a
[planned stop](#parada-planificada), which brings its own way back.

## Despliegue sin corte (#1327)

Un despliegue correcto no interrumpe a quien está usando hackOS: no hay ventana
de indisponibilidad, no se pierden sesiones y los clientes no recargan.

### Cómo se relevan las réplicas

`proxy` (Caddy, dentro del mismo Compose) es el único que publica puertos.
Cada segundo resuelve por DNS de Docker todas las réplicas en ejecución de
`api`, `web` y `worker` y reparte entre ellas. Si una réplica rechaza la
conexión, reintenta en otra durante hasta 30 s; una petición que ya llegó a
una réplica nunca se repite. El proxy externo (Caddy en otro LXC) sigue
apuntando a los mismos puertos y no cambia.

`incus-deploy.sh`, tras la migración, actualiza `proxy` (sólo se recrea si su
definición cambió) y releva `worker`, `api` y `web` por este orden:

1. Arranca una réplica nueva junto a la anterior
   (`up --no-recreate --scale <servicio>=2`). Recibe tráfico en cuanto escucha.
2. Espera su healthcheck. En `api` es `/readyz`, que exige PostgreSQL. Su campo `admission` sólo informa del estado de la admisión de peticiones y nunca cambia el resultado (#1367).
3. Si no queda sana, la elimina; la anterior nunca dejó de atender.
4. Si queda sana, para la anterior con `docker stop`, que drena (abajo) dentro
   de su `stop_grace_period`, y la elimina.

El worker va primero para que la API nueva nunca encole trabajo para un worker
más antiguo que ella. Un servicio no seleccionado (por ejemplo la API en un
despliegue sólo de web) sólo se releva si su definición de Compose cambió.

### Drenaje y tiempos máximos

| Servicio | Al recibir SIGTERM | Plazo |
|---|---|---|
| `api` | `/readyz` pasa a 503 `draining`; toda respuesta lleva `Connection: close`; deja de escuchar; termina las peticiones en curso; cierra cada SSE en un instante aleatorio dentro de `SSE_DRAIN_SPREAD_MS` (5 s); a los `SHUTDOWN_DRAIN_TIMEOUT_MS` (20 s) cierra lo que quede. | `stop_grace_period: 30s` |
| `web` | Next.js deja de escuchar y termina las peticiones en curso. | `30s` |
| `worker` | BullMQ deja de tomar trabajos y espera a que acaben los activos. | `60s` |
| `proxy` | Termina las peticiones en curso (`grace_period 10s`). Sólo se para si cambia su definición. | `15s` |

Cada relevo tarda como máximo la espera de salud (120 s) más el plazo de
drenaje del servicio. Los clientes SSE (web y nativo, `realtime-client.ts`) se
reconectan 1–1,25 s después del cierre y refrescan sus scopes; los eventos
publicados durante ese segundo no se reenvían, el refresco es la recuperación
(ver [`docs/realtime-transport.md`](../docs/realtime-transport.md)).

Medición de referencia (portátil, imagen real de la API, PostgreSQL, Valkey y
`proxy`, relevo de `api` con 16 clientes HTTP concurrentes y 20 SSE): 264 467
peticiones sin errores de conexión; la única respuesta no 2xx fue un 503 de
`/readyz` en la réplica que drenaba; los 20 SSE se reconectaron con un hueco
máximo de 1,24 s; la réplica nueva quedó sana en 7 s y la anterior drenó en
5 s. El worker se relevó con salida 0 en 1 s.

### Estado compartido entre réplicas y versiones

Nada de lo que un usuario necesita vive en la memoria de una réplica, así que
no hacen falta sesiones pegajosas:

| Estado | Dónde |
|---|---|
| Sesiones (Better Auth), claves de idempotencia, datos de dominio, auditoría | PostgreSQL |
| Rate limits de la app y de `/api/auth/*`, caché de lecturas compartida, secuencias y difusión SSE (`sse:<SSE_NAMESPACE>:*`), trabajos BullMQ | Valkey |
| Presupuestos de conexiones SSE y admisión de peticiones | Cada proceso, a propósito: limitan la carga de esa réplica |

Las dos versiones comparten `SSE_NAMESPACE` durante el solapamiento, así que un
evento publicado por la réplica antigua llega a los clientes de la nueva y al
revés. Valkey no conserva eventos perdidos durante una reconexión: PostgreSQL
sigue siendo la fuente de verdad.

### Compatibilidad durante el solapamiento y el rollback

Durante unos segundos atienden peticiones las dos versiones y el worker
antiguo puede procesar trabajos encolados por la API antigua. Cada release
debe ser compatible con la anterior en:

- **Esquema**: expand/contract. La migración se aplica antes del relevo con la
  versión anterior aún sirviendo, y un rollback arranca la versión anterior
  sobre el esquema ya migrado.
- **API y eventos SSE**: la web antigua puede hablar con la API nueva y al
  revés; añadir campos o eventos, no cambiar ni retirar los existentes en el
  mismo release. Un cambio de formato del canal SSE exige parar todas las
  réplicas a la vez (ver `docs/realtime-transport.md`).
- **Payloads de trabajos**: el worker nuevo debe aceptar los payloads que
  encola la API anterior.

### Parada planificada

Algunas migraciones dejan un esquema con el que la versión anterior no puede
funcionar. Son las que tienen un `db/planned-stops/<migración>.undo.sql` en la
imagen de la API. `incus-deploy.sh` las detecta y, en lugar del relevo sin corte:

1. Con la app en marcha, comprueba los datos. Si algo no encaja, termina sin
   haber tocado nada.
2. Pone la pantalla de mantenimiento, espera 10 s y para API y worker.
3. Vuelca la base en `/opt/hackos/planned-stops/`, migra y arranca la versión
   nueva. En el ensayo la pantalla duró 19 s, con pocos datos.
4. Si algo falla, deshace la migración, arranca la versión anterior y quita la
   pantalla. En producción además fija esa versión.

El actualizador automático no hace paradas: se niega y sigue la versión anterior.

**Antes del día.** Esta comprobación no cambia nada. `STOP:` es algo que hay que
resolver antes; `NOTE:`, algo que la migración decide y cómo:

```sh
docker exec -i hackos-production-postgres-1 sh -c \
  'psql -X -At -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < 1038_rooms_one_row.check.sql
```

**El día**, sin nadie evaluando:

1. Pausa todas las salas y termina o devuelve a la cola los equipos llamados o
   dentro. Con alguno activo, el despliegue se niega.
2. En producción, fija antes la versión en marcha para que el actualizador no se
   adelante: despliega `sha-<actual>` con `release_action=rollback`. Si se
   adelantase, la migración se niega y no cambia nada.
3. Despliega con el workflow «Deploy with Incus» (o el de staging) y
   `release_action=promote`.
4. Comprueba las salas, reanuda una, llama a un equipo, páusala y mira la tele.
5. Cuando todo esté bien, borra el volcado de `/opt/hackos/planned-stops/`:
   contiene datos personales.

**Volver atrás.** En el servidor, no desde el workflow, que usaría los scripts de
la versión antigua y se niega:

```sh
services.sh production deploy sha-<commit anterior> --rollback
```

Para, vuelca, reconstruye el esquema anterior con lo escrito desde la migración y
arranca la versión antigua. Sin `--rollback` se niega.

**Si se corta a medias**, repite el mismo despliegue: continúa donde estaba. Si
tampoco puede volver atrás, deja la pantalla de mantenimiento e indica la ruta
del volcado; restáuralo con `pg_restore --clean --if-exists` antes de arrancar.

### Límites

- Una petición que sigue en una réplica cuando vence su plazo de drenaje se
  corta; el cliente no vio el resultado y las mutaciones críticas se
  reintentan sin duplicar efectos con su `Idempotency-Key`. Un trabajo que
  supera los 60 s del worker se reintenta cuando expira su bloqueo de BullMQ.
- Recrear `proxy` (sólo cuando cambia su definición) o reiniciar PostgreSQL,
  Valkey o MinIO sí produce un corte breve. El proxy externo puede absorber el
  reinicio de `proxy` con `lb_try_duration` en su `reverse_proxy`.
- `services.sh recreate` y `backups restore` siguen recreando contenedores con
  corte; `deploy` es el camino sin corte.
- Durante el relevo corren dos réplicas del servicio: el host necesita memoria
  libre para una réplica extra de `api`/`worker` (2 GiB) o `web` (1 GiB).
- Durante el solapamiento la réplica antigua y la nueva comparten el mismo
  volumen `*-memory` (p. ej. `web-memory`), así que los gauges de memoria de
  contenedor alternan entre ambas hasta que la antigua termina.
- El proxy reparte en round-robin `/metrics` (`:9464`) entre las réplicas de
  `worker`, así que los contadores scrapeados pueden saltar mientras conviven.

### Primer despliegue con `proxy`

Mientras `proxy` no está en marcha, `api` y `web` aún publican los puertos.
El primer release que lo incluye los mueve una vez: recrea `api`, `worker` y
`web` sin puertos y arranca `proxy`, con un corte de pocos segundos. Hacerlo
fuera de horas de uso. En producción el actualizador automático
(`hackos-auto-update.timer`, cada 5 min) desplegaría ese release en cuanto se
publique: fijar antes una retención (`services.sh production deploy
sha-<actual>` con `release_action=rollback` deja `mode=hold`) y promoverlo a
mano en la ventana elegida. A partir de ahí todos los despliegues son relevos.

### Validación en staging

Antes de confiar en el relevo en producción, repetirlo en staging con uso
real y anotar los resultados en la PR o issue del release:

1. Con la web abierta en varios navegadores y la app nativa con SSE activo,
   generar tráfico concurrente contra `api.<dominio>` (lecturas y
   operaciones: escaneos de acreditación y transiciones de cola con
   `Idempotency-Key`).
2. Desplegar un release con `services.sh staging deploy sha-<commit>`.
3. Observar antes, durante y después: errores 5xx y de conexión en el proxy
   externo, latencia (`/metrics`), `hackos_sse_disconnects_total{reason="shutdown"}`
   y el tiempo hasta que los clientes recuperan el estado sin recargar.
4. Repetir con un release que no arranca (por ejemplo un tag con una variable
   obligatoria rota) y confirmar que la versión anterior sigue atendiendo.

## Orden de despliegue

Ejecutar desde la raíz del repositorio en el host correspondiente. En
producción es el LXC de producción; en staging es el host ARM64. El orden
conserva el proyecto existente y no elimina volúmenes.

```sh
CONFIG=/etc/hackos/hackos.env
RELEASE=sha-<40-lowercase-hex>
export IMAGE_TAG="$RELEASE" API_IMAGE_TAG="$RELEASE" WEB_IMAGE_TAG="$RELEASE"
COMPOSE=(docker compose --env-file "$CONFIG" -f deploy/docker-compose.yml)

./deploy/scripts/check-env.sh "$CONFIG"
"${COMPOSE[@]}" config >/dev/null

# 1. Descargar todas las imágenes; no hay build en ningún paso.
"${COMPOSE[@]}" pull

# 2. Arrancar dependencias y esperar sus healthchecks.
"${COMPOSE[@]}" up -d --wait --wait-timeout 120 postgres valkey minio

# 3. Asegurar el bucket S3. Es idempotente.
"${COMPOSE[@]}" run --rm minio-init

# 4. Si BACKUPS_ENABLED=true, ejecutar el backup antes de modificar el
#    esquema. El script usa los mismos ficheros de entorno y toma el lock.
if grep -q '^BACKUPS_ENABLED=true$' "$CONFIG"; then
  /opt/hackos/backup.sh production
fi

# 5. Ejecutar explícitamente la migración one-shot.
"${COMPOSE[@]}" run --rm migrate

# 6. Asegurar el proxy que publica los puertos.
"${COMPOSE[@]}" up -d --wait --wait-timeout 120 proxy

# 7. Relevar worker, api y web: réplica nueva junto a la anterior, esperar a
#    que esté sana y sólo entonces parar (drenar) y eliminar la anterior.
for service in worker api web; do
  old_ids="$("${COMPOSE[@]}" ps --all --quiet "$service")"
  "${COMPOSE[@]}" up -d --no-deps --no-recreate --pull never --scale "$service=2" "$service"
  # Esperar a que el contenedor nuevo esté "healthy" (docker inspect), luego:
  docker stop $old_ids && docker rm $old_ids
done
```

`incus-deploy.sh` automatiza estos pasos, espera la salud de cada réplica
nueva por id y deshace el relevo si falla.

El entrypoint de `server.js` conserva además la comprobación de migraciones de
seguridad propia de la aplicación; el servicio `migrate` sigue siendo el paso
operativo explícito y bloquea el arranque mediante `depends_on` hasta terminar
correctamente.

## Render worker (optional, #1420)

`render` draws the campaign pieces with Chromium and FFmpeg. What it does, its protocol,
its limits and why Chrome's own sandbox is off are in
[campaign rendering](../docs/campaign-render.md#render-worker). It is a Compose profile:
without it, nothing here changes, not even what is pulled.

To enable it on a host:

1. Copy the brand folder, for example to `/srv/hackos-brand/hackudc-2027`, readable by
   uid 1000 (`chmod -R a+rX`). It is not in the repo or in the image.
2. In the environment file set `COMPOSE_PROFILES=render`, `HACKOS_BRAND_DIR` to that
   folder and `RENDER_WORKER_URL=http://render:3002`, and `RENDER_SECRET`
   (`openssl rand -base64 32`) where the other secrets are. The API and the worker read
   the last two; without them, asking for a render answers 503.
3. Leave 2 GiB of RAM free for it, run `check-env.sh`, and deploy an API release published
   after this service existed: older ones have no `hackos-render` image.

A deployment updates it last, once the release is recorded, and an API release replaces it.
If it does not get healthy the deployment says so and still succeeds: the rest of hackOS
does not depend on it. A render in course when its container is replaced goes back to
the queue and is made again.

To disable it, stop it first and then empty `COMPOSE_PROFILES` and `RENDER_WORKER_URL`.
What is queued waits until it is enabled again or someone cancels it:

```sh
docker compose --env-file /etc/hackos/hackos.env -f /opt/hackos/docker-compose.yml \
  --profile render rm --stop --force render
```

## Service operations

Interactive deployment resolves production releases and explicitly selected SHAs
before showing targets, and offers only units published in GHCR for that SHA.
A web-only release offers Web; API/worker retain their independently deployed
image tag. A release with both images also offers the combined target. A release
with neither image reports that state and returns to the menu. The selected
images are validated again before confirmation. Staging latest stays
target-dependent and finds the newest published SHA for the selected units.

### Alerts and incidents

Alert rules, the external probe, the Alertmanager example and the runbooks are in
[`docs/observability.md`](../docs/observability.md) (#539, #1367). They are
loaded by the monitoring infrastructure, not by a deployment.

### Container resource metrics

The production Compose file collects cgroup v2 RAM/swap/OOM data inside each
hackOS container and serves it through the existing API/worker Prometheus
endpoints. It does not deploy a host agent, open a metrics port, or mount the
Docker socket. The API mounts the non-API samples read-only from private tmpfs
volumes; expired samples are omitted instead of reported as zero.

The deployment runs the one-shot `metrics-init` job after pulling the API
image and before it brings up the datastores. Its only task is to copy the
static reader into the executable `metrics-tools-v2` named volume. Its contents
must survive this one-shot exiting, so the executable is not stored on tmpfs;
the JSON sample volumes remain tmpfs/noexec. A deployment whose Compose definition
changes recreates the affected datastore containers in the normal Compose way;
schedule that brief restart outside event traffic when possible.

Every deployment installs the same operator helper at
`/opt/hackos/services.sh`. The first argument must be the explicit environment
(`staging` or `production`); the helper derives the corresponding Compose
project name and refuses any other environment. It uses the host environment
files and the same deployment lock as the release script.

For staging, run the commands over the staging host's private SSH path:

```sh
STAGING_USER=staging-user
STAGING_HOST=staging-tailnet-host

ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging status
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging logs --tail 200 api worker web
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging logs --follow api
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging logs --event-type error api
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging start
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging recreate api
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging release api
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging available
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging deploy latest --both
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging deploy sha-<40-hex> --api
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging stop api
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging shutdown
```

For production, run the same helper through the private Incus path:

```sh
PRODUCTION_INSTANCE=production-instance

incus exec "$PRODUCTION_INSTANCE" -- /opt/hackos/services.sh production status
incus exec "$PRODUCTION_INSTANCE" -- /opt/hackos/services.sh production logs --tail 200 api worker web
incus exec "$PRODUCTION_INSTANCE" -- /opt/hackos/services.sh production start
incus exec "$PRODUCTION_INSTANCE" -- /opt/hackos/services.sh production shutdown
```

For an interactive menu, replace the action with `shell`:

```sh
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging shell
incus exec "$PRODUCTION_INSTANCE" -- /opt/hackos/services.sh production shell
```

The shell includes the CLI-only `system:superadmin` setup and management flow.
It calls the official server-side scripts in the API image, so grants and
revocations remain audited and the last active superadmin cannot be removed.
The interactive shell supports arrows, Enter or right-arrow to select,
left-arrow/Escape/`b` to go back exactly one menu level, and `q` to quit. Service actions use Space
to select multiple services and Enter to confirm. Status includes a short
reason for stopped one-shot or failed containers. The log view supports
multi-select filters (`error`, `warning`, `request`, `health`) and optional
custom text search, with refresh/follow/filter/service navigation and an export
command for saving remote logs locally. Selected event categories are combined;
custom text narrows the result further.
The home screen is task-led: **Overview**, **Operate installed services**,
**View logs**, **Images and releases**, **Manage superadmins**, and **Help**.
The service screen contains only direct start, stop, recreate and stop-all actions;
it never accesses the registry. The release screen separates inspection,
published-image browsing, deployment and local rebuild instructions. Published images are grouped by
canonical SHA; each row shows the channel and API/web availability. `Deploy
latest` resolves the newest published commit on the selected channel without
enumerating per-image metadata first. Selecting a SHA first shows that list,
then asks for the chosen tag and target unit. Deployment
resolves and displays the immutable SHA, and requires typing `DEPLOY` before
pulling or replacing anything. Lifecycle actions identify whether they are
starting existing containers or recreating installed images, then explicitly
say when they are waiting for health checks. Deployments announce each phase:
configuration, GHCR refresh, image-revision verification, dependencies,
migrations, and the selected service replacement.

### Lifecycle and release operations are deliberately separate

The same distinction applies to the interactive shell's **Releases and
deployment** submenu and to the CLI:

| Operation | Registry/GitHub access | Effect |
|---|---|---|
| `start`, `stop`, `recreate`, `shutdown` | None | Operate only on containers and images already present on the host. `start` unpauses paused containers and starts existing stopped containers without pulling or rebuilding (falling back to `--pull never` only if a container was deleted); it never queries GHCR or downloads images. `recreate` explicitly uses Compose's `--pull never`. |
| `status`, `release` | Local Docker inspection only | Show service state; `release` also shows the deployed image, channel, commit and creation time. |
| `available` | GHCR package registry | List operator-selectable API/web images without serial per-image metadata requests, distinguishing `staging`, `main` and legacy SHA tags. |
| `deploy latest` | Resolves the current channel release, then pulls it | Deploys the exact immutable SHA selected for the environment; production uses the host-local deployment script and its safety gates. |
| `deploy sha-<commit>` | Validates the immutable SHA release, then pulls it | Deploy or roll back the selected API, web, or both units; production records a rollback hold. |

`latest` never means Docker `:latest`: every deploy resolves a published
immutable `sha-<40 hexadecimal characters>` tag. The command prints the
environment, affected units and selected image tag before acting.
The non-interactive equivalents are:

```sh
/opt/hackos/services.sh staging superadmin list
read -r -s SUPERADMIN_PASSWORD
printf '%s\n' "$SUPERADMIN_PASSWORD" | \
  /opt/hackos/services.sh staging superadmin create --email admin@example.org \
  --password-stdin --name Event --surname Admin
unset SUPERADMIN_PASSWORD
/opt/hackos/services.sh staging superadmin grant --email existing@example.org
/opt/hackos/services.sh staging superadmin revoke --email admin@example.org
```

Replace `staging` with `production` when operating the production project.
For production, run the command through Incus as shown above, for example:
`incus exec "$PRODUCTION_INSTANCE" -- /opt/hackos/services.sh production
superadmin list`.
Create a new account only from a protected operator session; use `grant` when
the account already exists. The optional `--allow-existing-admin` override is
deliberate and should be used only when a second superadmin is required.

`status` includes stopped containers, `logs` accepts Compose service names, and
`start` starts the long-running runtime plus its required one-shot dependencies
and waits for health checks. `recreate` force-recreates selected services
without building; `release` shows the OCI revision and image build timestamp.
`stop` can target selected services, while `shutdown` stops the whole project.
Both retain persistent data. Release updates still go through immutable-image
CD; local rebuilds are for a repository checkout, not a deployment host.
The helper does not manage a host-level tunnel or proxy. Superadmin commands
use the running API container when available, otherwise a disposable one.

Capture a filtered log stream locally from your workstation:

```sh
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging logs \
  --event-type error api > hackos-api-errors.log
ssh "$STAGING_USER@$STAGING_HOST" /opt/hackos/services.sh staging logs \
  --match "request completed" --tail 500 api worker > hackos-requests.log
```

The interactive log view's `e` action prints an `ssh` + `scp` + cleanup block
when a remote file is preferable. When the shell was entered over SSH, the
current SSH user, server address, and non-default port are offered as the
default target; press Enter to accept it. `HACKOS_SSH_TARGET` and
`HACKOS_SSH_PORT` can override that default when an SSH alias is preferred.
When the shell was entered through Incus, provide the workstation-reachable
target at the prompt. The temporary remote file is removed only after `scp`
succeeds, so a failed transfer can be retried.

Use `ssh -tt ... logs --follow api` for a live colored stream.

Para revisar el estado y los logs:

```sh
"${COMPOSE[@]}" ps
"${COMPOSE[@]}" logs --tail=200 api worker web migrate
```

Para parar el runtime sin tocar datos:

```sh
"${COMPOSE[@]}" down
```

No usar `down --volumes` en una operación normal. El estado ya no vive en
volúmenes anónimos de Compose, sino en el volumen persistente del LXC; aun así,
una operación de limpieza o restauración sobre `/mnt/data` puede destruirlo.

## Persistencia y copias

El LXC debe montar su volumen persistente Incus en `/mnt/data`. Compose usa
`/mnt/data/postgres` y `/mnt/data/minio` mediante bind mounts; el despliegue
crea esos directorios si faltan y nunca declara volúmenes externos o de
proyecto. PostgreSQL contiene la fuente de verdad, auditoría, sesiones y
outbox; MinIO contiene ficheros y logos. Valkey es deliberadamente efímero:
BullMQ sólo marca el reloj y la señal realtime, mientras el estado durable
permanece en PostgreSQL.

Antes de un evento, verificar una restauración de PostgreSQL y MinIO. Con los
backups activados, `backup.sh` guarda un dump custom de PostgreSQL y un
manifiesto (imagen, última migración, tamaño y ETag del dump) bajo
`BACKUP_S3_PREFIX/<environment>/snapshots/<timestamp>/`, y refleja el bucket MinIO de
forma incremental en `BACKUP_S3_PREFIX/<environment>/minio/`. No borrar ni
recrear `/mnt/data` para actualizar imágenes.

`S3_PUBLIC_URL` debe ser una URL HTTPS de un ingress de objetos accesible por
el navegador y gestionado fuera de esta red. MinIO no publica ningún puerto en
el host; el ingress S3 debe
proporcionar el camino hasta su API sin publicar la consola. Los ficheros
privados siguen pasando por el API.

## Backups en AWS S3

Sólo se respalda producción. Crear manualmente un bucket privado en una sola
región (sin replicación entre regiones) y un usuario IAM exclusivo para
backups. El coste esperado es de céntimos al mes. Configuración del bucket,
pensada para no pagar de más:

- Bloquear todo acceso público y cifrar con SSE-S3 (gratuito; SSE-KMS cobra
  por petición y no aporta aquí).
- **Sin versionado**: de los ficheros sólo se guarda la última versión
  (`BACKUP_S3_PREFIX/production/minio/`, mirror incremental que no borra).
- Regla de ciclo de vida que limita las copias de la base de datos: expirar
  `BACKUP_S3_PREFIX/production/snapshots/` a los 35 días (unas 35 copias con
  frecuencia diaria; más en días de evento con copias horarias) y abortar
  subidas multipart incompletas a los 2 días. No usar Object Lock ni Glacier.
- Política IAM mínima: `s3:PutObject`, `s3:GetObject`, `s3:ListBucket`,
  `s3:GetBucketLocation` y `s3:AbortMultipartUpload` sobre el bucket y el
  prefijo. Sin `s3:DeleteObject`: un servidor comprometido no puede borrar
  los backups; la expiración la hace el ciclo de vida.
- Un presupuesto AWS (Budgets) con aviso a unos pocos euros.

```text
# /etc/hackos/hackos.env
BACKUPS_ENABLED=true
BACKUP_FREQUENCY=daily # disabled, daily, weekly or monthly
BACKUP_S3_REGION=eu-west-1
BACKUP_S3_BUCKET=hackos-backups
BACKUP_S3_PREFIX=hackos

# /etc/hackos/hackos.env (chmod 600)
BACKUP_S3_ACCESS_KEY_ID=...
BACKUP_S3_SECRET_ACCESS_KEY=...
```

La primera copia puede probarse dentro del LXC con (o desde el shell de
operador: `services.sh production backups create`):

```sh
/opt/hackos/backup.sh production
```

La infraestructura instala el timer al aplicar la configuración del LXC. Usa
`BACKUP_FREQUENCY=disabled` para no programarlo, o `daily`, `weekly` o
`monthly` después de validar las credenciales y una restauración. La frecuencia
no acepta expresiones cron arbitrarias; así una edición del `.env` no puede
inyectar opciones en systemd. Staging no se respalda: `backup.sh` rechaza
ese entorno.

El manifiesto se escribe el último: un snapshot sin `manifest.txt` está
incompleto y no debe restaurarse. Debe validarse una restauración antes del
primer evento. Este helper no descifra SOPS ni imprime credenciales; la
programación periódica queda gestionada por la configuración de
infraestructura, no por un despliegue de aplicación.

## Archivos canónicos

- [`docker-compose.yml`](./docker-compose.yml): runtime único.
- [`.env.example`](./.env.example): plantilla combinada de producción.
- [`.staging.env.example`](./.staging.env.example): configuración no secreta de staging.
- [`.secrets.example`](./.secrets.example): secretos separados de staging.
- [`scripts/check-env.sh`](./scripts/check-env.sh): validación previa sin
  revelar secretos.
- [`scripts/backup.sh`](./scripts/backup.sh): backup opt-in de PostgreSQL
  y MinIO a AWS S3, más `list`, `status`, `verify`, `restore`, `undo` y `unlock`
  (ver [`docs/backup-restore.md`](../docs/backup-restore.md)); también desde
  `services.sh <environment> backups …` y el menú del shell.
- [`qualification/backup-restore-drill.sh`](./qualification/backup-restore-drill.sh):
  ensayo local de backup, restauración y deshacer; CI lo ejecuta cada mes.
- [`scripts/services.sh`](./scripts/services.sh): operaciones seguras de estado,
  logs y ciclo de vida para los proyectos staging y production.
- La infraestructura genera las unidades systemd del backup a partir de
  `BACKUP_FREQUENCY`.
- [`../docs/env-vars.md`](../docs/env-vars.md): contrato de variables por
  proceso.

### Google Wallet environment isolation (H28)

Set a different approved `GOOGLE_WALLET_EVENT_TICKET_CLASS_ID` in production
and staging, including when both use the same issuer/service account. Both
API and worker receive this variable. Recreate both after changing it. Sharing
a class lets staging event saves overwrite production ticket content.
`GOOGLE_WALLET_BACKGROUND_COLOR` defaults to Apple's `#a3d5ff`; explicit env
values take precedence. Recovery for existing passes and image configuration:
[Wallet architecture](../docs/event-config-wallet.md).
