# Guest browsing and login

## Behaviour
- Guests can browse home, food shops, menus, reviews, marketplace listings and community posts for the configured default condo.
- Guests can add food to the local cart. Confirming an order, chatting, saving favorites and account pages require login. Login returns to the previous page.
- Residents can sign in using Google or an email OTP. New residents complete the existing profile form.
- Verified email and Google identity are associated with the same user where the email matches. Phone login and phone registration are disabled by default. Legacy endpoints can be enabled explicitly with ENABLE_LEGACY_PHONE_LOGIN=true for isolated migration or test environments.

## Configuration
1. Create a Google OAuth web client in Google Cloud Console. Add the deployed web origin and local development origin to Authorized JavaScript origins.
2. Set GOOGLE_CLIENT_ID on the API and VITE_GOOGLE_CLIENT_ID to the same value when building the web app.
3. In Brevo, verify the sender and authenticate the sending domain. Set BREVO_API_KEY and BREVO_SENDER_EMAIL on the API. BREVO_SENDER_NAME is optional. Keep the API key on the server.
4. Set WEB_ORIGIN to the allowed web origins and DEFAULT_CONDO_ID to the condo used by guests and new registrations.
5. Run the Prisma migration with pnpm --filter @sunnymart/api db:deploy before deploying the new API. Rebuild the web app after setting VITE_GOOGLE_CLIENT_ID.

For production without an SMS gateway, set SMS_PROVIDER=disabled and QA_ALLOW_CONSOLE_SMS=false. Keep ENABLE_LEGACY_PHONE_LOGIN=false for email-only login. In development, the console email sender exposes test codes when Brevo is not configured.

Google sign-in requires a Google-authoritative email for automatic linking. Other email addresses can use email OTP. OTP codes expire after five minutes, have resend and attempt limits, and are single-use.

## Verification
- Browse and add to cart while signed out, then confirm an order and verify return to the cart after login.
- Register and sign in again with email OTP, and verify Google sign-in with the same verified Gmail resolves to the same account.
- Verify private endpoints reject guests and existing seller accounts retain their IDs and orders.
- Test real email delivery and Google login against configured credentials in a staging environment.

## Password and LINE login

The login screen supports email/password, Google and LINE. Email signup verifies ownership with an OTP before completing the resident profile. Passwords must be 6–128 characters. Password recovery uses an email OTP and revokes refresh sessions. Existing Google accounts can set a password using Forgot password after email verification.

For LINE Login, create a LINE Login channel in the LINE Developers Console. Configure the API environment:

```env
LINE_CHANNEL_ID=your_channel_id
LINE_CHANNEL_SECRET=your_channel_secret
LINE_REDIRECT_URI=https://your-web-host/api/auth/line/callback
```

Register the exact callback URL in the channel's LINE Login settings. LINE recommends HTTPS for the callback. For local testing, use an HTTPS tunnel to the web proxy and set WEB_ORIGIN to that origin first. For production use the deployed HTTPS API/proxy callback and ensure WEB_ORIGIN starts with the web app's origin. The channel secret stays on the server. LINE uses an authorization code, state, nonce and PKCE. LINE accounts may add a verified email in the profile for password recovery.

After changing the API environment, restart the API. Apply new migrations with `pnpm --filter @sunnymart/api db:deploy`. Google requires the same client ID in the API and web environments as described above.

## Google button blocked by Content Security Policy

The web build copies `public/_headers` into `dist/_headers`. Cloudflare Pages
applies this file automatically. For a Node/Railway web service, build with
`pnpm --filter @sunnymart/web build` and start with
`pnpm --filter @sunnymart/web start`. The included static server applies
the same global headers and revalidates the app shell and service worker.
Vite preview does not apply the `_headers` file.

If a reverse proxy or CDN sets its own CSP, update that policy as well.
Multiple CSP headers are enforced together. The document response should
allow `https://accounts.google.com/gsi/client` in `script-src`,
`https://accounts.google.com/gsi/` in `frame-src`, and
`https://accounts.google.com/gsi/style` in `style-src`.
Register `https://talad-lukbaan.inzeniths.com` as an authorized JavaScript
origin for the web client. Set the public `VITE_GOOGLE_CLIENT_ID` before
building the web app and redeploy it. Verify the login page in DevTools
after deployment.
