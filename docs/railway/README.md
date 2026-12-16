# Railway Acceptance

These are templates. Replace placeholders before pasting into each Railway
service's Variables → Raw Editor. Never commit real secrets.

## Services

Create PostgreSQL, API and Web services in the same Railway environment.
The API template assumes the database service is named `Postgres`. Adjust the
reference if its name differs. Railway supplies PORT automatically.

For the API, generate separate keys using `openssl rand -base64 32` for
JWT_SECRET, DATA_ENCRYPTION_KEY and PHONE_HASH_KEY. If this is an existing
Acceptance deployment, retain its existing keys, especially the encryption
and phone hash keys. Changing them can make existing data inaccessible.

Set the Web service's public HTTPS origin in WEB_ORIGIN. If multiple origins
are needed, separate them with commas, with the preferred web origin first.
Set VITE_API_URL to the API's public HTTPS origin, without a trailing /api.
Register the same web origin in Google Auth Platform's Authorized JavaScript
origins. Set the same Google client ID in both services. The LINE callback
must match the registered LINE callback exactly.

Remove the Google, Brevo or LINE variables if that provider is not configured.
For LINE remove all three LINE variables together. For Brevo remove both
BREVO_API_KEY and BREVO_SENDER_EMAIL together.

## Build and start

Keep the repository root as the build context for both services (pnpm workspace).
Use Node 22 or newer and pnpm 10.28.0.

API build command
```sh
pnpm install --frozen-lockfile && pnpm --filter @sunnymart/api build
```
API pre-deploy command (after backing up the Acceptance database)
```sh
pnpm --filter @sunnymart/api db:deploy
```
API start command
```sh
pnpm --filter @sunnymart/api start
```
See docs/acc-migrations.md for migration preflight. Never run migrate reset
against Acceptance.

Web build command
```sh
pnpm install --frozen-lockfile && pnpm --filter @sunnymart/web build
```
Serve apps/web/dist using a static web server configured to listen on PORT.
For a simple Railway service, a possible start command is
`pnpm --filter @sunnymart/web exec vite preview --host 0.0.0.0 --port $PORT`.
Vite preview is intended for previewing builds. Use a production static
server for a public production deployment.

Web VITE_* variables must be set before building. Redeploy the Web service
after changes. Do not put secrets in VITE_* variables.

The local upload directory is ephemeral on Railway unless backed by a volume.
For persistent media use a volume mounted at UPLOAD_DIR or configure R2 with
STORAGE_PROVIDER=r2 and R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ENDPOINT,
R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY on the API service.

The app uses cookies for authentication. Separate public Railway domains may
encounter browser cross-site cookie restrictions, particularly for LINE.
Prefer same-site custom domains or a same-origin /api reverse proxy. With a
proxy, leave VITE_API_URL unset and register the web origin plus
/api/auth/line/callback as the LINE callback.
