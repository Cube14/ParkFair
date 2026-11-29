# ParkFair Phase 8A zero-cost Android pilot

## Architecture and release boundary

One Render Free Node.js web service runs Node 24. Express serves the React build and JSON API on the same HTTPS origin. Render terminates public TLS, and Express binds to the assigned port on all interfaces. Readiness checks a writable transaction-capable MongoDB topology. React uses relative `/api`. The Android pilot uses the public API URL. The operator initializes Atlas collections and indexes before admitting traffic. Fairness optimizer development is suspended.

The browser uses an exact HTTPS origin allowlist and a Secure, HttpOnly, SameSite=Strict `__Host-` refresh cookie. Production login requires explicit browser or native session transport. Existing role checks and refresh rotation apply. The Render configuration trusts one ingress hop and uses per-IP limits in one app instance. Before inviting participants, verify apparent client addresses and independent limits through the actual service. Keep additional proxies and direct ingress out of this setup. Production startup rejects insecure database TLS options, reset flags and WhatsApp sending flags. Production schedule creation is disabled.

| Workstation dependency | Pilot behavior |
| --- | --- |
| Local Mongo and Node HTTPS on 5443, emulator API at `10.0.2.2`, Android debug CA and private LAN address | Atlas and hosted public HTTPS. Pilot config rejects workstation CA settings and local-style API URLs. |
| Expo development client, Metro 8082 and ADB reverse | EAS bundles a standalone Android APK. Device sign-in and file import still require hosted acceptance. |
| Vite's localhost proxy | Express serves the web build with a relative API base. |
| Renderer 8174, ADB reverse, Porsche and environment GLBs, HDRIs, generated posters and cinematic arrival frames | Remain in local review. Native release shows vehicle records and the existing approved schematic and accessible list for a known Siddha-A assignment. The Porsche GLB was removed from Git tracking and remains on the workstation. It may still exist in earlier Git history. |
| Temporary native garage still and legacy web photographs, videos and Lottie files awaiting clearance or release approval | The pilot uses the existing layout, branding and gradients with these assets omitted. Review the explicit fallback before distribution. |

## Atlas and Render setup after approval

1. In Atlas, create a dedicated project and use **Database → Create → Free (M0)**, in a region near the selected Render service. Keep paid options and paid backup add-ons off. Use a new database named `parkfair_pilot`. If there is no Free option, stop for owner review. [Atlas cluster options](https://www.mongodb.com/docs/atlas/manage-clusters/)
2. Open **Security → Database & Network Access → Database Users**. Add a password-authenticated runtime user with the specific `readWrite` role on `parkfair_pilot` only. Restrict the user to the pilot cluster where available. Use a temporary bootstrap user scoped to the same database with collection and index creation privileges. Rotate and revoke any previously exposed credentials and review access history. [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/)
3. Under **Database & Network Access → IP Access List**, add the operator’s expiring address for bootstrap. Add every CIDR listed under **Render service → Connect → Outbound** once the service exists. Remove temporary operator access and revoke the bootstrap user after verification. Regional CIDRs are shared, so retain the restricted database account and keep Atlas closed to the world. [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/add-ip-address-to-list/) · [Render outbound ranges](https://render.com/docs/outbound-ip-addresses)
4. Open **Database → Connect → Drivers**, select Node.js, and use the Atlas SRV hostname and supplied options with the explicit `parkfair_pilot` database path. Percent-encode password special characters once. Store the URI in a secret manager. Run the operator commands below from the allowlisted network. [Atlas driver connection](https://www.mongodb.com/docs/atlas/driver-connection/)
5. In Render, use a **Hobby workspace with no payment method** so included-usage exhaustion pauses builds or suspends the service. Check **Billing → Monthly Included Usage**. Use **New → Blueprint**, connect the approved repository and `feature/parkfair-2.0-foundation` branch, and select `render.yaml`. Confirm the settings below before applying. In **Environment**, enter the runtime Atlas URI, a strong random JWT signing secret and the exact assigned browser HTTPS origin without a path. If Render assigns a different name, update the origin before browser tests. [Render Blueprint](https://render.com/docs/blueprint-spec) · [Build minutes and spend](https://render.com/docs/build-pipeline) · [Free-service billing](https://render.com/docs/faq)
6. Under **Render service → Connect → Outbound**, record every CIDR and add them to Atlas. Wait for the IP entries to become active. After bootstrap, use **Manual Deploy** only if the first deploy needs to be retried. Verify readiness, direct React routes, anonymous admin denial, web cookie/logout, native sessions and client-specific rate limits. Verify from an authorized Android device with the laptop disconnected before inviting anyone. [Render manual deploy](https://render.com/docs/deploys) · [Render free limits](https://render.com/docs/free)

### Exact Render settings and commands

| Dashboard setting | Selection |
| --- | --- |
| Type / Runtime / Instance | Web Service / Node / Free |
| Branch / Root Directory | `feature/parkfair-2.0-foundation` / blank (repository root) |
| Name / Region | `parkfair-pilot` if available / nearest suitable region to Atlas |
| Auto-Deploy / Health Check Path | Off / `/api/health/ready` |
| Pre-Deploy Command / Disk | Blank / none |

In the dashboard, paste each command on one line. The start command sets an absolute SPA path before switching to the backend package. Render selects Node 24 and skips its automatic dependency install so each package uses its own lockfile. [Render Node setup](https://render.com/docs/deploy-node-express-app) · [Node version](https://render.com/docs/node-version) · [Render environment defaults](https://render.com/docs/environment-variables)

```bash
# Build Command
npm --prefix frontend ci --include=dev && PARKFAIR_PILOT_WEB=1 VITE_API_BASE_URL=/api npm --prefix frontend run build && npm --prefix backend ci --omit=dev
# Start Command
PARKFAIR_WEB_ROOT="$PWD/frontend/dist" npm --prefix backend start
```

### Environment names

| Scope | Names |
| --- | --- |
| Render service | `NODE_ENV`, `NODE_VERSION`, `SKIP_INSTALL_DEPS`, `MONGODB_URI`, `JWT_SECRET`, `WEB_ORIGINS`, `TRUST_PROXY_HOPS`, `WHATSAPP_ENABLED`, `WHATSAPP_SEND_APPROVED`, `ENABLE_DEV_RESETS` |
| Runtime | `PORT` (platform supplied), `PARKFAIR_WEB_ROOT` (start command) |
| Bootstrap operator only | `NODE_ENV`, `MONGODB_URI`, `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD` |
| EAS production profile | `EXPO_PUBLIC_API_URL` (public), `PARKFAIR_PILOT` (profile setting) |
| Web build | `PARKFAIR_PILOT_WEB`, `VITE_API_BASE_URL` (build command) |

Keep Atlas credentials and the signing secret in protected backend or operator environments. Keep them out of Expo and Vite variables, command arguments and artifacts.

### Build, verify and bootstrap

```powershell
# After approval, from the allowlisted operator workstation.
# Load the operator variables from your secret manager.
cd backend
npm ci --omit=dev
node scripts/pilot-database.js --verify
node scripts/pilot-database.js --apply
```

`--verify` checks a TLS connection and a read transaction. `--apply` targets only `parkfair_pilot`. It creates collections and indexes, then creates the first administrator and approved inventory in one transaction. Reruns preserve the administrator and existing inventory. It rejects conflicting existing state and creates no residents, vehicles, cycles or allocations. Roll new indexes out separately after reviewing existing data. Clear bootstrap variables and revoke the temporary user after setup.

For Atlas failures, separate SRV/TXT lookup, access-list/TCP failures, TLS and authentication. Resolve the SRV records and test TCP to the returned targets. Test TLS with `openssl s_client -connect <SRV-target>:<port> -servername <SRV-target> -verify_hostname <SRV-target> -verify_return_error` using the standard trusted CA store. Check hostname, time, chain and inspection proxies. Re-run the Node verifier with the Atlas URI and confirm its auth source, user role and access list. Keep certificate and hostname verification enabled. [Atlas troubleshooting](https://www.mongodb.com/docs/atlas/troubleshoot-connection/) · [Render and Atlas](https://render.com/docs/connect-to-mongodb-atlas)

### Android APK after approval

Link the project to the owner's Expo Free account. In **Project → Environment Variables → production**, set the public hosted HTTPS API URL ending in `/api`. Restrict internal build links to authorized Expo users. Confirm Free build quota, review the archive and fallback, and verify the Android application ID and signing key before building. Keep the keystore and its credentials in the owner’s protected storage. Reuse the same key for subsequent APKs. An APK signed with a different key cannot replace an existing install with the same application ID.

```powershell
cd mobile
npx eas-cli@latest build:configure --platform android
npx eas-cli@latest build:inspect --platform android --profile pilot --stage archive --output "$env:TEMP/parkfair-pilot-archive"
npx eas-cli@latest build --profile pilot --platform android
```

The profile uses APK packaging with the development client disabled. Validate installation, signed launch, authentication, parking details and upload on a physical Android device without Metro or ADB reverse. Stop if a build requires a paid plan or the fallback lacks owner approval. iOS source remains supported outside this Android-only profile. [EAS APK builds](https://docs.expo.dev/build-reference/apk/) · [EAS CLI](https://docs.expo.dev/eas/cli/) · [EAS internal distribution](https://docs.expo.dev/build/internal-distribution/) · [EAS environments](https://docs.expo.dev/eas/environment-variables/usage/) · [EAS upload exclusions](https://docs.expo.dev/build-reference/easignore/)

## Free-tier operation and Phase 8B scheduler design

Render Free can spin down after 15 idle minutes. A real user request can take about a minute to wake the service, and a native request may time out before that. Retry after readiness returns. Expect occasional restarts and usage-limit interruptions. Keep durable data in Atlas. The local service filesystem is ephemeral. Avoid uptime pings or artificial keep-alive traffic. [Render free limits](https://render.com/docs/free)

The following design is deferred to Phase 8B. No worker, job endpoint or production execution is enabled here.

1. Use a Cloudflare Workers Free Cron Trigger at the approved IST cycle boundary. Cloudflare cron is UTC, so midnight IST is 18:30 UTC the preceding day. The worker signs a POST to the job runner with a dedicated secret held in both platforms, a timestamp and a unique request ID. Require HTTPS, bounded clock skew, constant-time signature verification and durable replay protection. The endpoint accepts only a due-work tick and returns a small result. The worker has no Atlas credentials or administrator session. [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
2. Keep MongoDB as the schedule and audit store. Reuse the existing publication approval, activation revalidation and write-fence checks. Add durable completion jobs with stable operation keys. Claim due jobs with an atomic state transition and bounded lease, with attempt counts and retry times. Finalize under the same transaction as the state change. Retries use new signed request IDs and retain the job's operation key. Repeating an already completed activation or completion must return its prior result. Superseded or unauthorized work must fail safely.
3. Select all eligible jobs with due times at or before the current time, in bounded batches. Recover expired claims on the next genuine tick after a crash or cold start. If the wake-up times out, allow a bounded retry within verified free-tier limits or leave the job due for the next trigger. Provide an authorized manual run for overdue work. Show due time, delay, attempts and reason in the admin workspace. Reconcile completion and activation ordering and audit every outcome before enabling schedules.

## Operational gaps and rollback

| Area | Remaining work |
| --- | --- |
| Multi-cycle Excel and image intake | Current CSV/XLSX passes one revision for one cycle. Define multi-cycle staging and confirm OCR accuracy and privacy. |
| Expo push | Add approved device registration, credentials, opt-in and scoped delivery. Mock dispatch is test-only. |
| WhatsApp | Design user-initiated sharing with a preview and platform share UI. Assess official WhatsApp Business API consent, templates and provider operations separately. |
| Recovery and monitoring | Set recovery objectives. Establish encrypted database-only backups and an isolated restore drill. Monitor service readiness, auth failures and Atlas connections. Evaluate a shared limiter before scaling. [Atlas backups](https://www.mongodb.com/docs/atlas/backup-restore-cluster/) |
| Mobile distribution | Complete Android signing and real-device checks after media approval. Keep iOS out of this pilot. |

Before admitting data, establish encrypted database-only dumps and a restore drill using MongoDB Database Tools. Use a restricted backup credential, store the archive off Render and pause pilot writes for a consistent logical backup where the Free tier lacks point-in-time recovery. Record the last working commit and deploy before updates. Keep auto-deploy off and use **Render → service → Deploys → Rollback** to the last verified build if needed. Recheck environment, health and auth. Code rollback leaves Atlas data in place. Restore a known backup into an isolated target and verify counts, indexes, roles and publications before an approved cutover. Retain prior signed Android versions and recheck client/API compatibility before redistribution. [Atlas backups](https://www.mongodb.com/docs/atlas/backup-restore-cluster/) · [Render rollback](https://render.com/docs/rollbacks)

## Local verification

- All 41 backend tests passed against the isolated replica set. Frontend lint and mobile lint/typecheck passed. The exact Render build and start commands passed on Linux Node 24.22.3 with clean dependency installs and production settings.
- The isolated local TLS replica set supported the read probe and transaction bootstrap. Rerunning left one administrator, 21 inventory addresses including the isolated test address, and zero allocations. Unique indexes persisted. The compiled SPA and JSON API, port override, web cookie, native session, role checks and disabled reset/schedule controls passed.
- The Android-only Expo export passed. It contained the public API URL and omitted the known local renderer and emulator endpoints, database and private configuration markers, and review-only asset markers. The pilot web bundle also passed the marker and excluded-media checks. The pilot config rejected workstation TLS, local API URLs and iOS. The default config still lists both platforms.
- No hosted account, signed APK or iOS build was created during this checkpoint. Real Atlas credentials and network access, public Render ingress, signing and owner review of the fallback remain acceptance gates. The local development stack was preserved.
