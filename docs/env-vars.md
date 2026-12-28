# Variables de entorno del runtime multi-arquitectura

Staging on an ARM64 host and production in a Linux/x86_64 LXC use
[`deploy/docker-compose.yml`](../deploy/docker-compose.yml) as one Compose
application. The environment-file contract is intentionally different:

- **Production:** one combined `/etc/hackos/hackos.env`, mode `0600`.
- **Staging:** the existing pair `/etc/hackos/hackos.env` and
  `/etc/hackos/hackos.secrets`; the second file has precedence and is mode
  `0600`.

Production usage:

```sh
docker compose \
  --env-file /etc/hackos/hackos.env \
  -f deploy/docker-compose.yml config
```

El fichero de producción contiene configuración y secretos y debe tener
permisos `0600`; no se copia a las imágenes. Staging conserva la separación
actual porque su workflow ya entrega el fichero de configuración y el de
secretos por separado. El despliegue no busca `.env` ni `.env.<environment>`
dentro de `/opt/hackos`.

La plantilla combinada de producción está en
[`deploy/.env.example`](../deploy/.env.example). Staging usa
[`deploy/.staging.env.example`](../deploy/.staging.env.example) junto con
[`deploy/.secrets.example`](../deploy/.secrets.example). Los valores reales se
generan y cargan fuera del repositorio. El fichero raíz
[`.env.example`](../.env.example) es sólo para overrides del API local y
[`apps/mobile/.env.example`](../apps/mobile/.env.example) contiene únicamente
valores públicos compilados en la app móvil.

## Ficheros del host

En producción, crear y mantener un único fichero combinado:

| Fichero | Debe contener | Protección |
|---|---|---|
| `/etc/hackos/hackos.env` | `IMAGE_TAG`, dominios/CORS, puertos, identificadores, credenciales, correo, backups S3, fixtures y PEM Wallet. | `0600`; nunca se imprime ni se versiona. |

En staging, mantener la pareja existente:

| Fichero | Contenido | Protección |
|---|---|---|
| `/etc/hackos/hackos.env` | Configuración no secreta, tags y dominios. | No contiene secretos reales. |
| `/etc/hackos/hackos.secrets` | Contraseñas, tokens, credenciales y PEM. | `0600`; nunca se imprime ni se versiona. |

`IMAGE_REPO` y `WEB_IMAGE_REPO` no pertenecen al fichero: son referencias fijas
de Compose. La plantilla enlazada arriba es la lista completa y la tabla
siguiente especifica cada variable individualmente.

## Reglas del contrato

| Variable | Ubicación | Obligatoria | Uso |
|---|---|---:|---|
| `IMAGE_TAG` | configuración | sí | Tag inmutable de las imágenes de aplicación. Debe coincidir con `sha-` seguido de 40 caracteres hexadecimales en minúscula. |
| `API_IMAGE_TAG`, `WEB_IMAGE_TAG` | derivadas por el despliegue | no | Tags inmutables independientes para la imagen API y web. `incus-deploy.sh` los exporta para un release parcial y conserva el tag de la unidad que no cambió; no hace falta añadirlos al fichero del host. |
| `API_DOMAIN` | configuración | sí | Hostname público del API, sin esquema. Se convierte en `https://...` para Better Auth y el runtime web. |
| `WEB_DOMAIN` | configuración | sí | Hostname público del frontend, sin esquema. |
| `ANDROID_APP_CERT_SHA256` | configuración | no | Huellas SHA-256 (separadas por comas, formato `AA:BB:…`) de los certificados de firma de la app Android (subida y firma de Play). `web` las publica en `/.well-known/assetlinks.json` para abrir enlaces de etiquetas de empresa y compartir credenciales con `com.hackudc.os`; debug solo abre enlaces (#935). Vacía: el fichero no lista apps y el enlace abre la web. Huella de Play y activación: `deploy/README.md` § App links. |
| `CORS_ORIGINS` | configuración | sí | Lista separada por comas; debe incluir `https://${WEB_DOMAIN}`. |
| `PUBLISH_BIND_ADDRESS` | configuración | no | Dirección de publicación HTTP; `0.0.0.0` para el proxy de otro LXC y `127.0.0.1` si comparte host. |
| `API_PUBLISH_PORT`, `WEB_PUBLISH_PORT`, `WORKER_METRICS_PUBLISH_PORT` | configuración | no | Puertos del host para API, web y métricas del worker; por defecto `3000`, `3001` y `9464`. Los publica el servicio `proxy`, no las réplicas (#1327). |
| `PROXY_TRUSTED_PROXIES` | configuración | no | Rangos (CIDR separados por espacios) desde los que `proxy` acepta `X-Forwarded-For`; por defecto `private_ranges`. Debe incluir la IP del proxy TLS externo, o todas las peticiones compartirían su IP en rate limits y auditoría. |
| `EDGE_NETWORK_NAME` | configuration | no | Existing Docker network used by a host-level tunnel/proxy when the optional shared ingress profile is enabled; defaults to the Compose-owned `hackos-edge`. |
| `EDGE_NETWORK_EXTERNAL` | configuration | no | Set to `true` only when `EDGE_NETWORK_NAME` already exists. `proxy` joins it with the aliases `api` and `web`, and `minio` with its service name; the replicas, PostgreSQL and Valkey remain private. |
| `HACKOS_DATA_DIR` | configuración | no | Ruta absoluta al volumen persistente; por defecto `/mnt/data`, con `postgres/` y `minio/` debajo. |
| `COMPOSE_PROFILES` | configuration | no | `render` starts the campaign render worker with the rest. Empty by default: the service does not exist for Compose and its image is not pulled. See [campaign rendering](./campaign-render.md#render-worker). |
| `HACKOS_BRAND_DIR` | configuration | with `render` | Absolute path on the host of the brand folder, which is not in the repo; `render` mounts it read-only and its user (uid 1000) has to be able to read it. |
| `RENDER_WORKER_URL` | configuration | with `render` | Where the `worker` service finds the render worker: `http://render:3002` in Compose. Empty by default: asking for a render answers 503 `campaign_render_not_configured`. |
| `RENDER_SECRET` | secret | with `render` or `RENDER_WORKER_URL` | Shared by the render worker and its caller, at least 32 characters. The render worker does not start without it, and `api` and `worker` count as not configured. |
| `RENDER_TIMEOUT_SECONDS` | configuration | no | Longest render before it is killed, from 1 to 3600; 300 by default. |
| `POSTGRES_USER`, `POSTGRES_DB` | configuración | sí | Identidad y base inicial de PostgreSQL; no son secretos. |
| `MINIO_ROOT_USER`, `S3_ACCESS_KEY` | configuración | sí | Identificador administrativo de MinIO y nombre de la cuenta de aplicación; sus contraseñas pertenecen al fichero de secretos. |
| `S3_BUCKET` | configuración | no | Bucket creado por `minio-init`, por defecto `hackos`. |
| `S3_REGION` | configuración | no | Región S3 para el cliente SDK; por defecto `us-east-1`. |
| `S3_PUBLIC_URL` | configuration | required in production | Public HTTPS object URL served by the environment's object-storage ingress; Compose publishes only the MinIO S3 API, never its console. |
| `BACKUPS_ENABLED` | configuración | no | `false` por defecto; con `true`, el despliegue ejecuta `backup.sh` antes de `migrate`. |
| `BACKUP_FREQUENCY` | configuración | no | Frecuencia del timer gestionado por infraestructura: `disabled` (por defecto), `daily`, `weekly` o `monthly`. Requiere `BACKUPS_ENABLED=true` salvo `disabled`. |
| `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_PREFIX` | configuración | si los backups están activos | Región AWS, bucket privado y prefijo para las copias. |
| `BACKUP_STATUS_METRICS_FILE` | configuración | no | Ruta donde `backup.sh production status` escribe las métricas de estado para el textfile collector de node_exporter ([observability.md](./observability.md)). |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | secreto | si los backups están activos | Clave IAM limitada al bucket (sin `s3:DeleteObject`); nunca se pasan a `api`, `worker` ni `web`. |
| `MAIL_PROVIDER` | configuración | no | `smtp`; el transporte se mantiene explícito para el despliegue. |
| `MAIL_FROM_ADDRESS` | configuración | sí\* | Remitente de los correos. \*Basta con definir esta o `MAIL_AUTH_FROM_ADDRESS`: si falta una, se usa la otra; en producción el worker se niega a enviar correo si no hay ninguna. El `api` recibe sólo las cuatro variables de remitente (`MAIL_FROM_*`, `MAIL_AUTH_FROM_*`) para mostrar al solicitante desde qué dirección le llegará la decisión, y nunca las credenciales SMTP. |
| `MAIL_FROM_NAME` | configuración | no | Nombre del remitente, por defecto `hackOS`. |
| `MAIL_AUTH_FROM_ADDRESS`, `MAIL_AUTH_FROM_NAME` | configuración | no | Remitente de los correos transaccionales (`auth.*`: verificación, contraseña, invitaciones; y la decisión de admisión). Si están vacíos se usa `MAIL_FROM_*`; si solo se define este remitente, también se usa para las notificaciones. En producción usa otro subdominio que las notificaciones; ver [`email-ses.md`](./email-ses.md). |
| `MAIL_REPLY_TO` | configuración | no | Buzón vigilado para el `Reply-To` de todos los correos. |
| `MAIL_SES_CONFIGURATION_SET` | configuración | no | Conjunto de configuración de Amazon SES (cabecera `X-SES-CONFIGURATION-SET`) que encamina rebotes y quejas. |
| `MAIL_SES_EVENTS_TOPIC_ARN` | configuración | no | Tema de Amazon SNS donde ese conjunto publica entregas, rebotes y quejas. Lo reciben `api`, que atiende `POST /api/campaigns/email-events`, y `worker`, que marca los mensajes de campaña. Vacío: la ruta responde 503 y los envíos dicen que no hay datos del proveedor. Necesita `MAIL_SES_CONFIGURATION_SET`. Ver [`email-ses.md`](./email-ses.md#9-resultados-de-las-campañas). |
| `SMTP_HOST`, `SMTP_PORT` | configuración | sí para SMTP | Host y puerto del relay SMTP. Por defecto usa `587` con STARTTLS; Amazon SES se configura aquí mediante su interfaz SMTP. |
| `SMTP_TLS_SERVERNAME` | configuración | no | Nombre del certificado TLS cuando `SMTP_HOST` es una IP privada o un nombre interno; mantiene la validación del certificado del relay. |
| `SMTP_USER`, `SMTP_PASS` | secreto | no | Credenciales opcionales del relay SMTP; se dejan vacías si el relay no autentica. |
| `SMTP_SECURE` | configuración | no | `false` (por defecto) para STARTTLS en 587; `true` para SMTPS, que inicia TLS al conectar (normalmente en 465). |
| `SMTP_REQUIRE_TLS` | configuración | no | `true` en producción por defecto: rechaza un relay STARTTLS que no pueda cifrar la conexión. No aplica cuando `SMTP_SECURE=true`. |
| `MOBILE_APP_SCHEME` | configuración | no | Esquema de la app móvil, por defecto `hackos`. |
| `MOBILE_MIN_BUILD` | configuración | no | Build nativa mínima soportada de la app móvil (cabecera `X-HackOS-Build`); por debajo, la API responde `426 upgrade_required`. `0` (por defecto) lo desactiva. Aplica a los builds que no indican su plataforma. Ver [mobile-release](./mobile-release.md#minimum-supported-build). |
| `MOBILE_MIN_BUILD_IOS`, `MOBILE_MIN_BUILD_ANDROID` | configuración | no | Mínimo propio de cada tienda para los builds que envían `X-HackOS-Platform` (iOS y Android numeran sus builds por separado). Vacío o sin definir: usa `MOBILE_MIN_BUILD`. Ver [mobile-release](./mobile-release.md#minimum-supported-build). |

El script [`deploy/scripts/check-env.sh`](../deploy/scripts/check-env.sh)
valida estos valores, evita tags mutables y comprueba los bloques de correo y
Wallet sin imprimir secretos.

### Variables derivadas o fijadas por Compose

Estas variables pertenecen al esquema del API, pero no se escriben en los
ficheros de producción porque Compose las fija o las construye desde el
contrato anterior:

| Variable | Valor en producción | Motivo |
|---|---|---|
| `NODE_ENV` | `production` | Fijado en `api`, `worker` y `migrate`. |
| `WORKERS_INLINE` | `false` | El worker corre en su propio contenedor. |
| `TRUST_PROXY` | `true` | Caddy termina TLS y reenvía la IP del cliente. |
| `DATABASE_URL` | `postgres://...@postgres:5432/...` | Construida por Compose; no se duplica en los ficheros. |
| `VALKEY_URL` | `redis://...@valkey:6379` | Construida por Compose; contiene el secreto de Valkey. |
| `BETTER_AUTH_URL` | `https://${API_DOMAIN}` | Derivada del hostname público del API. |
| `WEB_URL` | `https://${WEB_DOMAIN}` | Derivada del hostname público del frontend. |
| `S3_ENDPOINT` | `http://minio:9000` | Ruta privada del servicio S3 dentro de Compose. |
| `HOST` | `0.0.0.0` | Default interno del API; no modifica el puerto publicado. |
| `PORT` | `3000` | Puerto interno fijo del contenedor API. |
| `API_IMAGE_TAG`, `WEB_IMAGE_TAG` | tags seleccionados por `incus-deploy.sh` | Compose necesita una referencia independiente para cada unidad de release. Si no se proporcionan, ambas usan `IMAGE_TAG` para mantener la compatibilidad con el uso directo de Compose. |

`HOST` y `PORT` siguen documentadas aquí porque forman parte del esquema de
configuración del API, aunque no son variables del contrato operativo del LXC.

## Variables por proceso

La tabla muestra las variables que terminan dentro de cada contenedor. Las
variables agrupadas se detallan en las secciones siguientes.

| Servicio | Variables |
|---|---|
| `postgres` | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` |
| `valkey` | `VALKEY_PASSWORD` |
| `minio` | `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_BROWSER=off` |
| `minio-init` | `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET` |
| `migrate` | `NODE_ENV=production`, `DATABASE_URL`, `BETTER_AUTH_SECRET` |
| `api` | `NODE_ENV`, `WORKERS_INLINE`, `DATABASE_URL`, `VALKEY_URL`, auth, URLs públicas, remitente del correo, almacenamiento, Wallet, Live Activities, traducción, observabilidad, límites operativos, fixtures API-only, `RENDER_WORKER_URL`, `RENDER_SECRET` |
| `worker` | `NODE_ENV`, `WORKERS_INLINE`, `DATABASE_URL`, `VALKEY_URL`, auth/URLs para enlaces, almacenamiento, Wallet, Live Activities, correo, `RENDER_WORKER_URL`, `RENDER_SECRET` y tuning del worker |
| `web` | `API_DOMAIN`, `WEB_DOMAIN`, `ANDROID_APP_CERT_SHA256` |
| `render` (optional) | `RENDER_SECRET`, `RENDER_TIMEOUT_SECONDS`; its image fixes the rest |

`DATABASE_URL` y `VALKEY_URL` se ensamblan dentro de Compose a partir de las
credenciales del fichero de secretos. El puerto del API (`3000`) y el del web
(`3001`) están fijados por las imágenes y no son variables de este contrato.
Las variables `BACKUP_S3_*` sólo las consume el helper de backup en el host; no aparecen
en ningún contenedor de aplicación.

### Base de datos, Valkey y almacenamiento

| Variable | Procesos | Notas |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | `postgres`; Compose para `api`, `worker`, `migrate` | Identidad, contraseña y destino de la base; el usuario y la base están en configuración, la contraseña en secretos, y se convierten en `DATABASE_URL`. |
| `SSE_NAMESPACE` | `api`, `worker` | SSE Pub/Sub namespace; defaults to `production` in Compose, otherwise `NODE_ENV`. Use the same value across replicas/workers and a distinct value per environment sharing Valkey. Logical database numbers do not isolate Pub/Sub. See [realtime transport](./realtime-transport.md#broker-environment-isolation-897). |
| `VALKEY_PASSWORD` | `valkey`; Compose para `api`, `worker` | Se usa en `VALKEY_URL=redis://:<password>@valkey:6379`. Valkey no persiste datos. |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | `minio-init`, `api`, `worker` | El identificador está en configuración y la clave en secretos; `minio-init` crea la cuenta de servicio y la limita al bucket. No es la cuenta root de MinIO. |
| `S3_ENDPOINT` | `api`, `worker` | Fixed at `http://minio:9000`; do not replace it with the public object URL. |
| `S3_REGION` | `api`, `worker` | Región lógica del cliente S3; `us-east-1` funciona con MinIO. |
| `S3_BUCKET` | `api`, `worker`, `minio-init` | Debe ser el mismo bucket en los tres procesos; por defecto `hackos`. |
| `S3_PUBLIC_URL` | `api`, `worker` | The environment's HTTPS object URL; only used for public logo URLs. |
| `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` | `minio`, `minio-init` | Administración de MinIO; no se entrega a API, worker ni web. |

### Public MinIO bucket and the object-storage ingress

En producción, el API guarda los objetos en el MinIO privado mediante
`S3_ENDPOINT=http://minio:9000` y devuelve URLs públicas con
`S3_PUBLIC_URL=https://s3.hackudc.com/hackos/`. Por ejemplo, un logo con la clave
`enterprises/42/logo-default.png` se sirve en:

```text
https://s3.hackudc.com/hackos/enterprises/42/logo-default.png
```

`minio-init` permite lectura anónima sólo bajo `enterprises/`, que contiene
logos públicos. `uploads/` y `profiles/` (fotos de cuenta y CV del
directorio) permanecen privados y sólo se descargan mediante el API autorizado. No se debe convertir todo el bucket en anónimo porque eso
expondría ficheros de solicitudes.

El ingress externo debe publicar únicamente la API S3 de MinIO para
`s3.hackudc.com`; la consola de MinIO no se publica. Conceptualmente, Caddy
debe hacer:

```caddyfile
s3.hackudc.com {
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

The ingress headers above restrict active content when an SVG logo is opened
directly, including previously uploaded logos. Apply them to the live ingress;
updating this example alone does not change a deployed proxy.

The Compose runtime publishes only MinIO's S3 API through
`S3_PUBLISH_PORT`; the console remains disabled. `S3_PUBLIC_URL` does not
create the route by itself: Caddy must route only `/hackos/enterprises/` to
the LXC's `hackos:9000` S3 API, never to the console or other bucket prefixes.
Until that route and DNS exist,
logo URLs are well-formed but not browser-reachable. `EDGE_NETWORK_NAME` and
`EDGE_NETWORK_EXTERNAL` provide the optional Docker-network connection for a
host-level tunnel; infrastructure still owns its hostname routes.

### API

Además de las variables de las dependencias anteriores, `api` recibe:

| Grupo | Variables |
|---|---|
| Auth y origen | `BETTER_AUTH_URL`, `WEB_URL`, `BETTER_AUTH_SECRET`, `MOBILE_APP_SCHEME`, `CORS_ORIGINS`, `TRUST_PROXY=true` |
| Secreto de auth (#537) | `BETTER_AUTH_SECRET`: con `NODE_ENV=production` el API y el worker no arrancan si está vacío, tiene menos de 32 caracteres, es el valor de desarrollo o un marcador (`CHANGE_ME`) o es casi un único carácter repetido. Genéralo con `openssl rand -base64 32` (`deploy/scripts/gen-secrets.sh`); `check-env.sh` también exige 32 caracteres. |
| Base del proceso | `NODE_ENV=production`, `WORKERS_INLINE=false`, `LOG_LEVEL`, `APP_ENVIRONMENT`, `APP_RELEASE` (estampados en cada log; Compose los deriva de `COMPOSE_PROJECT_NAME` y del tag desplegado, [observability.md](./observability.md)) |
| Pool PostgreSQL | `DB_POOL_MAX`, `DB_IDLE_TIMEOUT_MS`, `DB_CONNECTION_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS`, `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS` |
| Admisión (#1367) | `REQUEST_ADMISSION_MAX_HOLD_MS` (por defecto `300000`: tiempo máximo que una petición puede retener un hueco de admisión; pasado ese plazo se libera una sola vez y se registra un `warn` con método, ruta y carril), `REQUEST_ADMISSION_MAX_WAIT_MS` (por defecto `10000`: tiempo máximo en la cola de admisión; pasado ese plazo la petición recibe `503` con `Retry-After: 2`), `REQUEST_ADMISSION_MAX_CONCURRENT` (por defecto `4 × DB_POOL_MAX`, `96` en Compose: peticiones admitidas a la vez; el acceso a Postgres lo ordena aparte la compuerta de conexiones del pool). Ver `docs/request-admission.md`. |
| SSE | `SSE_MAX_CONNECTIONS_GLOBAL`, `SSE_MAX_CONNECTIONS_PER_TOPIC`, `SSE_MAX_CONNECTIONS_PER_CLIENT`, `SSE_WRITE_TIMEOUT_MS` |
| Drenaje al desplegar (#1327) | `SHUTDOWN_DRAIN_TIMEOUT_MS` (por defecto `20000`: plazo para terminar peticiones en curso antes de cerrar todas las conexiones), `SSE_DRAIN_SPREAD_MS` (por defecto `5000`: ventana en la que se reparten los cierres de SSE). Su suma debe quedar por debajo del `stop_grace_period` de `api` (30 s). |
| Scanners (#560) | Los valores por defecto por cuenta de staff y por ventana de 60 s son `RATE_LIMIT_SCAN_MAX=120` (ventana `RATE_LIMIT_SCAN_WINDOW_SECONDS`), `RATE_LIMIT_SNAPSHOT_MAX=20` (ventana `RATE_LIMIT_SNAPSHOT_WINDOW_SECONDS`). Consulta la [medición local](./rate-limiting.md#scanner-capacity-560) y verifica el reparto de dispositivos y las ráfagas de reconexión antes de cambiar estos valores. |
| Push | `LOG_EXPO_PUSH_TICKETS`, `LOG_EXPO_PUSH_TOKENS`, `LOG_EXPO_PUSH_UNSAFE_DEBUG` |
| Traducción | `TRANSLATE_PROVIDER`, `GOOGLE_TRANSLATE_API_KEY`, `LIBRETRANSLATE_URL`, `LIBRETRANSLATE_API_KEY` |
| Wallet | `APPLE_PASS_TYPE_IDENTIFIER`, `APPLE_TEAM_IDENTIFIER`, `APPLE_PASS_ORGANIZATION`, `APPLE_PASS_CERTIFICATE_PEM`, `APPLE_PASS_KEY_PEM`, `APPLE_PASS_KEY_PASSPHRASE`, `APPLE_WWDR_CERTIFICATE_PEM`, `APPLE_APNS_ENVIRONMENT`, `APPLE_PASS_APP_STORE_ID`, `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_EVENT_TICKET_CLASS_ID`, `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_WALLET_PRIVATE_KEY_PEM`, `GOOGLE_WALLET_LOGO_URL`, `GOOGLE_WALLET_HERO_IMAGE_URL`, `GOOGLE_WALLET_WIDE_LOGO_URL`, `GOOGLE_WALLET_BACKGROUND_COLOR`, `WALLET_FOREGROUND_COLOR`, `WALLET_LABEL_COLOR`, `WALLET_WEBSITE_URL`, `WALLET_SHOW_DIRECTIONS`, `WALLET_SHOW_SCHEDULE`, `WALLET_SCHEDULE_URL`, `WALLET_ANDROID_PACKAGE_NAME`, `WALLET_ANDROID_STORE_URL`, `WALLET_APPLE_OPTIONS_JSON`, `WALLET_GOOGLE_CLASS_OPTIONS_JSON`, `WALLET_GOOGLE_OBJECT_OPTIONS_JSON` |
| GitHub | `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` (secreto), `GITHUB_APP_PRIVATE_KEY_PEM` (secreto, PEM o base64), `GITHUB_WEBHOOK_SECRET` (secreto). Opcionales y todas juntas; sin ellas la vinculación de repositorios queda desactivada. Ver [GitHub activity](./github-activity.md). |
| Redes sociales (#1420) | `ZERNIO_API_KEY` (secreto), `ZERNIO_PROFILE_ID`, `ZERNIO_WEBHOOK_SECRET` (secreto). Opcionales; sin las dos primeras los canales responden 503, no se programa ni se publica nada y el resto funciona igual. Las reciben `api` y `worker`, que es quien publica. Cada entorno tiene su perfil y su clave: el perfil debe llamarse en Zernio exactamente como `WEB_DOMAIN`, y si no coincide se rechaza, así que copiar los valores de producción a staging no publica nada. `ZERNIO_API_URL` solo sirve para un proveedor falso en local: Compose no la pasa y en producción el API no arranca con otra dirección. Ver [Social provider](./campaigns/social-provider.md). |
| Discord (#1420) | `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_SECRET` (secretos). Opcionales; sin el primero, Discord no aparece en las campañas, y sin el segundo no se dan roles a sponsors ni organizadores. Los reciben `api` y `worker`. Cada entorno tiene su propio bot, y el servidor se elige en los ajustes de cada edición. `DISCORD_API_URL` funciona como `ZERNIO_API_URL`. Ver [Discord](./campaigns/discord.md). |
| Live Activities | `APNS_KEY_ID`, `APNS_AUTH_KEY_P8`, `APNS_BUNDLE_ID` (por defecto `com.hackudc.os`), `LIVE_ACTIVITY_LEAD_MINUTES` (por defecto `15`; valor inicial del ajuste del evento, que lo sobrescribe en la base de datos), `LIVE_ACTIVITY_DEADLINE_LEAD_MINUTES` (por defecto `180`; solo sin `hacking_starts_at`, si no la cuenta atrás dura todo el hacking), `LIVE_ACTIVITY_ACCREDITATION_LEAD_MINUTES` (por defecto `60`), `LIVE_ACTIVITY_ACCREDITATION_TAIL_MINUTES` (por defecto `60`); las tres son valores iniciales de los ajustes del evento (Ajustes del evento → Actividades en directo), que los sobrescriben en la base de datos. Opcionales; `APNS_KEY_ID` y `APNS_AUTH_KEY_P8` (base64 del `.p8`, secreto) van juntos y requieren `APPLE_TEAM_IDENTIFIER`; el gateway es `APPLE_APNS_ENVIRONMENT`. Ver [Live Activities](./live-activities.md). |
| Fixtures | `REVIEW_FIXTURE_PASSWORD`, `REVIEW_FIXTURE_DELETION_PIN` |

El API no recibe variables de correo ni la cuenta root de MinIO.

### Worker

`worker` recibe, además de base de datos, Valkey, auth, URLs y almacenamiento:

| Grupo | Variables |
|---|---|
| Proceso | `NODE_ENV=production`, `WORKERS_INLINE=false`, `LOG_LEVEL`, `APP_ENVIRONMENT`, `APP_RELEASE`, `LOG_EXPO_PUSH_TICKETS`, `LOG_EXPO_PUSH_UNSAFE_DEBUG`, `METRICS_PORT=9464`, `METRICS_HOST` (opcional, por defecto `0.0.0.0`) |
| Pool y outbox | `DB_POOL_MAX`, `DB_IDLE_TIMEOUT_MS`, `DB_CONNECTION_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS`, `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS`, `NOTIFICATION_OUTBOX_BATCH_SIZE`, `CAMPAIGN_EMAIL_PER_MINUTE` (correos de campaña por minuto entre todos los workers, por defecto `300`; siempre por debajo de lo que admite el relay) |
| Correo | `MAIL_PROVIDER`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, `MAIL_AUTH_FROM_ADDRESS`, `MAIL_AUTH_FROM_NAME`, `MAIL_REPLY_TO`, `MAIL_SES_CONFIGURATION_SET`, `MAIL_SES_EVENTS_TOPIC_ARN`, `SMTP_HOST`, `SMTP_TLS_SERVERNAME`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`, `SMTP_REQUIRE_TLS` |
| Wallet | El mismo bloque de Wallet que usa API, porque el worker empuja sincronizaciones de pases. |
| Live Activities | El mismo bloque que API: el worker `live-activities` envía los pushes de APNs y Android. |

El worker recibe `SSE_NAMESPACE` para publicar en el mismo entorno que el API.
El worker no recibe `CORS_ORIGINS`, límites SSE, rate limits de scanner,
fixtures ni credenciales de administración de MinIO.

## Qualification pre-evento y presupuesto

La qualification es un stack desechable de carga previa al evento. Usa una base
de datos y Valkey aislados, cuentas sintéticas y una red interna sin ingress;
se destruye después de recuperar el resultado. No reutiliza ningún servicio,
volumen, secreto o estado de producción. Sus límites de `postgres`, `valkey`,
`api` y `worker` deben ser exactamente los de producción para que
`validation.releaseBudgetPassed` sea una señal significativa. El runner es un
arnés de prueba independiente y `migrate` es un helper one-shot: ambos tienen
límites propios, pero el conjunto sigue bajo el presupuesto de memoria de
producción.

La carga por defecto representa 600 participantes, 35 personas de staff, 30
representantes de sponsors, 12 salas y 7 colas, con 3 colas compartidas. El
pool base es `DB_POOL_MAX=24` por proceso. Con una API y un worker, el cálculo
de conexiones es `(1 × 24) + (1 × 24) + 12 operativas = 60`, por debajo de
`max_connections=100`; las 12 conexiones operativas cubren migración,
mantenimiento, administración y superusuario.

### Migrate y web

`migrate` es un proceso one-shot: sólo necesita `DATABASE_URL` y
`BETTER_AUTH_SECRET` para ejecutar la cadena SQL y sus comprobaciones de
compatibilidad. No recibe Valkey, S3, correo, Wallet ni configuración web.

`web` sólo recibe `API_DOMAIN` y `WEB_DOMAIN`, que el servidor Next.js expone
en `/runtime-config.js`, y la configuración pública `ANDROID_APP_CERT_SHA256`
para `/.well-known/assetlinks.json` (#935). No recibe ninguna variable secreta
ni dependencias de datos.

## Secretos opcionales del relay SMTP

- `SMTP_HOST` es obligatorio para el transporte SMTP; `SMTP_USER` y
  `SMTP_PASS` sólo si el relay autentica.
- Apple Wallet: `APPLE_PASS_CERTIFICATE_PEM`, `APPLE_PASS_KEY_PEM` y
  `APPLE_WWDR_CERTIFICATE_PEM` deben estar todos presentes o todos ausentes.
- Google Wallet: `GOOGLE_WALLET_ISSUER_ID`,
  `GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL` y
  `GOOGLE_WALLET_PRIVATE_KEY_PEM` deben estar todos presentes o todos ausentes.

Los valores PEM se guardan como base64 en el fichero de secretos. Nunca se
bakean en una imagen ni se añaden al repositorio.

## Backups S3 (sólo producción)

Cuando `BACKUPS_ENABLED=true`, el helper exige una región AWS, un bucket y
prefijo válidos, y las dos credenciales IAM. Crea un dump custom de
PostgreSQL, un manifiesto bajo `BACKUP_S3_PREFIX/<environment>/snapshots/<timestamp>/` y
refleja el bucket MinIO de forma incremental en
`BACKUP_S3_PREFIX/<environment>/minio/`. La clave IAM no debe poder borrar
objetos y el bucket tiene su ciclo de vida configurado fuera del repositorio
(ver `deploy/README.md`). `BACKUP_FREQUENCY` determina el timer instalado por
la infraestructura; `disabled` permite mantener la copia previa a migraciones
sin programar ejecuciones periódicas.

## Valores fijos deliberados

`MAINTENANCE_DIR` (`/run/hackos/maintenance`, sólo en `api`) apunta al montaje de
solo lectura de `$HACKOS_DATA_DIR/maintenance`, donde `restore.sh` escribe
`state.json` mientras sustituye la base de datos. Con el fichero presente, la API
responde `503 maintenance_in_progress` salvo a las sondas y a
`GET /api/public/maintenance`; sin variable (desarrollo y tests) no hay puerta.

No existen variables para cambiar los repositorios de imágenes: son
`ghcr.io/danicallero/hackos-api` y `ghcr.io/danicallero/hackos-web`. Tampoco se
exponen variables de memoria. Los límites actuales están fijados en Compose:

| Servicio | Memoria |
|---|---:|
| `postgres` | `5g` + `memswap_limit=6g` |
| `valkey` | `2g` + `memswap_limit=3g` |
| `minio` | `1g` + `memswap_limit=2g` |
| `api` | `2g` + `memswap_limit=3g` |
| `worker` | `2g` + `memswap_limit=3g` |
| `web` | `1g` + `memswap_limit=2g` |

La suma declarada de RAM es `13 GiB` (`5 + 2 + 1 + 2 + 2 + 1`) y los servicios
tienen `6 GiB` de swap explícita para picos breves. El swap no es capacidad de
trabajo sostenida. Los límites no se cambian mediante variables de entorno.
Para cambiar uno, edita el Compose, recrea el servicio y comprueba
su salud:

```sh
# editar deploy/docker-compose.yml y la qualification si el servicio se refleja allí
docker compose --env-file /etc/hackos/hackos.env \
  -f deploy/docker-compose.yml up -d --force-recreate <service>
docker compose --env-file /etc/hackos/hackos.env \
  -f deploy/docker-compose.yml ps <service>
```

En staging, añade `--env-file /etc/hackos/hackos.secrets` después del fichero
de configuración en ambos comandos.

Después vuelve a ejecutar `deploy/qualification/validate-compose.mjs` y la
qualification completa antes de desplegar el cambio.

### Árbol de decisión de `DB_POOL_MAX`

El baseline operativo es 24; usa estas señales para decidir:

1. P2/P3 `429` o profundidad de espera alta con conexiones Postgres, latencia
   P0/P1 y memoria sanas: conserva 24 si es tráfico best-effort; si hace falta
   más throughput finito, sube el pool sólo tras recalcular conexiones y
   repetir qualification.
2. Conexiones cerca de 88, `hackos_db_pool_waiting`/lock waits en aumento:
   no subas el pool; reduce el burst, encuentra la consulta/bloqueo o revisa la
   topología.
3. OOM de Postgres: reduce pool o concurrencia y rehace el presupuesto de
   memoria antes de tocar `max_connections`.
4. Espera P0/P1 mientras P2/P3 se degrada: conserva 24 y revisa el camino
   prioritario. La admisión reserva 24 de sus 96 slots y la compuerta de
   conexiones 6 de las 24 para proteger de todo tráfico P2/P3, incluso
   usuarios autenticados, y la cola P2/P3 se limita a `max(16, 24 × 8) = 192`;
   no es una reserva de un slot por persona de staff ni preempción de
   peticiones activas.

La red `private`, la red de salida `egress`, sus alias de servicio y las rutas
internas de Postgres, Valkey y MinIO también son parte fija del contrato. Sólo
API y web publican los puertos configurables para el proxy de ingress.
PostgreSQL y MinIO usan bind mounts bajo `HACKOS_DATA_DIR`; Valkey no tiene
persistencia deliberada.

## CI/CD deployment paths

El workflow de build clasifica las rutas y publica sólo las imágenes afectadas
en GHCR para `linux/amd64` y `linux/arm64`, únicamente con `sha-<commit>`. El
workflow de deploy sólo acepta tags SHA completos; `incus-deploy.sh` exporta
`API_IMAGE_TAG` y `WEB_IMAGE_TAG` por separado para los releases parciales.
Nunca se usa `latest` ni un tag de rama mutable.

`build.yml` calls the reusable `deploy-staging-arm64.yml` job after at least one
selected image has published successfully for a push or manual rebuild on
`staging`. Runtime deployment-file changes also call it without publishing an
image: both application change flags are false, so the host retains its current
immutable API/web tags while Compose and the deployment scripts are refreshed.
A merge into `staging` creates that push, while a manual rebuild selects the
images explicitly, so an image deploy uses the exact
`sha-${{ github.sha }}` tags that were just built; it never races image
publication and never uses `latest`. Mobile and documentation-only changes
skip both image publication and deployment. The job uses the configured private-overlay
action to create an ephemeral CI node, reaches the ARM64 host over its private
address, and then uses SSH. The `staging` environment supplies the staging host
address, SSH user, and SSH port variables. The repository-level
`STAGING_CD_SSH_PRIVATE_KEY` and `STAGING_CD_SSH_KNOWN_HOSTS` secrets are
dedicated to this workflow and contain only the deployment key and pinned host
key; they are not application secrets. Public ingress is a separate always-on
service and is not the administration path. The staging workflow remains
manually dispatchable for an explicit SHA rollback or verification run.

`deploy-incus.yml` runs only when an authorized operator manually selects an
already-published release tag and its API/web image set. It needs a self-hosted
runner with local Incus access. Registering that runner is an infrastructure
prerequisite outside this repository.

Both paths transfer only Compose and deployment scripts. They do not receive
application secrets, decrypt SOPS, or use Docker Remote API. The host script
reads the canonical environment files, takes a lock, validates without
printing values, pulls pinned images, optionally runs the S3 backup and applies
migrations only for an API-image change, and waits for healthchecks on each
changed unit. Rollback selects an earlier SHA and does not automatically
reverse database migrations.

Google Wallet event classes must be isolated per deployment (H28): set distinct
`GOOGLE_WALLET_EVENT_TICKET_CLASS_ID` values for staging and production in both
API and worker. A shared issuer/service account is supported, but a shared
class lets staging overwrite production's event name, dates, and template.
`GOOGLE_WALLET_BACKGROUND_COLOR` defaults to `#a3d5ff`, matching Apple Wallet;
runtime Wallet settings inherit these environment values until saved in the
web editor. “Restore deployment defaults” clears the saved field overrides;
each image slot can separately restore its bundled/URL fallback. The three
`WALLET_*_OPTIONS_JSON` values must be JSON objects and default to `{}`.
explicit values override it. See [Wallet architecture](./event-config-wallet.md).
