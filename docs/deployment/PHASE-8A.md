# ParkFair Phase 8A deployment

## Architecture and release boundary

One Render service runs the root Node 24 Docker image. Express serves the React build and JSON API on the same HTTPS origin. Render terminates public TLS. The container binds to the assigned port on all interfaces. The readiness path checks a writable transaction-capable MongoDB topology. React uses relative `/api`, and signed mobile builds use the public API URL. The operator initializes Atlas collections and indexes before admitting traffic.

The browser uses an exact HTTPS origin allowlist and a Secure, HttpOnly, SameSite=Strict `__Host-` refresh cookie. Production login requires explicit browser or native session transport. Existing role checks and refresh rotation apply. The Render configuration trusts one ingress hop and uses per-IP limits in one app instance. Before inviting participants, verify apparent client addresses and independent limits through the actual service. Keep additional proxies and direct ingress out of this setup. Production startup rejects insecure database TLS options, reset flags and WhatsApp sending flags. Production schedule creation is disabled.

| Workstation dependency | Pilot behavior |
| --- | --- |
| Local Mongo and Node HTTPS on 5443, emulator API at `10.0.2.2`, Android debug CA and private LAN address | Atlas and hosted public HTTPS. Pilot config rejects workstation CA settings and local-style API URLs. |
| Expo development client, Metro 8082 and ADB reverse | EAS bundles the release app. Device sign-in and file import still require hosted acceptance. |
| Vite's localhost proxy | Express serves the web build with a relative API base. |
| Renderer 8174, ADB reverse, Porsche and environment GLBs, HDRIs, generated posters and cinematic arrival frames | Remain in local review. Native release shows vehicle records and the existing approved schematic and accessible list for a known Siddha-A assignment. The Porsche GLB was removed from Git tracking and remains on the workstation. It may still exist in earlier Git history. |
| Temporary native garage still and legacy web photographs, videos and Lottie files awaiting clearance or release approval | The pilot uses the existing layout, branding and gradients with these assets omitted. Review the explicit fallback before distribution. |

## Atlas and Render setup after approval

1. In Atlas, create a dedicated project and use **Database → Create**. Choose a free cluster if available and suitable, in a region near the selected Render service. Keep paid options off. Use a new database named `parkfair_pilot`. [Atlas cluster options](https://www.mongodb.com/docs/atlas/manage-clusters/)
2. Open **Security → Database & Network Access → Database Users**. Add a password-authenticated runtime user with the specific `readWrite` role on `parkfair_pilot` only. Restrict the user to the pilot cluster where available. Use a temporary bootstrap user scoped to the same database with collection and index creation privileges. Rotate and revoke any previously exposed credentials and review access history. [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/)
3. Under **Database & Network Access → IP Access List**, add the operator’s expiring address for bootstrap. Add every CIDR listed under **Render service → Connect → Outbound** once the service exists. Remove temporary operator access and revoke the bootstrap user after verification. Regional CIDRs are shared, so retain the restricted database account and keep Atlas closed to the world. [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/add-ip-address-to-list/) · [Render outbound ranges](https://render.com/docs/outbound-ip-addresses)
4. Open **Database → Connect → Drivers**, select Node.js, and use the Atlas SRV hostname and supplied options with the explicit `parkfair_pilot` database path. Percent-encode password special characters once. Store the URI in a secret manager. Run the operator commands below from the allowlisted network. [Atlas driver connection](https://www.mongodb.com/docs/atlas/driver-connection/)
5. In Render use **New → Blueprint** and connect the approved repository and branch. Select `render.yaml`. Review the single free candidate service, disabled auto-deploy, root Dockerfile, and `/api/health/ready` before applying. Supply the runtime Atlas URI and a strong random signing secret in the dashboard. Set the browser origin to the exact assigned HTTPS origin without a path or trailing slash. If the assigned URL differs from the expected service name, correct the origin under **Environment** before login tests. Confirm Atlas has the Render outbound CIDRs. Use **Manual Deploy** after access and bootstrap are in place. [Render Blueprint](https://render.com/docs/blueprint-spec) · [Docker on Render](https://render.com/docs/docker) · [Manual deploy](https://render.com/docs/deploys)
6. At the hosted URL verify readiness, direct React routes, unauthenticated admin read denial, web cookie and logout behavior, native sessions, and client-specific rate limits. Verify from an authorized device with the laptop disconnected. Review free-service cold starts and quotas before inviting anyone. [Render free service limits](https://render.com/docs/free)

### Environment names

| Scope | Names |
| --- | --- |
| Render service | `NODE_ENV`, `MONGODB_URI`, `JWT_SECRET`, `WEB_ORIGINS`, `TRUST_PROXY_HOPS`, `WHATSAPP_ENABLED`, `WHATSAPP_SEND_APPROVED`, `ENABLE_DEV_RESETS` |
| Platform/image | `PORT` (platform supplied), `PARKFAIR_WEB_ROOT` (image default) |
| Bootstrap operator only | `NODE_ENV`, `MONGODB_URI`, `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD` |
| EAS production profile | `EXPO_PUBLIC_API_URL` (public), `PARKFAIR_PILOT` (profile setting) |
| Docker web build | `PARKFAIR_PILOT_WEB`, `VITE_API_BASE_URL` (image settings) |

Keep Atlas credentials and the signing secret in protected backend or operator environments. Keep them out of Expo and Vite variables, command arguments and artifacts.

### Build, verify and bootstrap

```powershell
# Repository root, with no database credentials.
docker build -t parkfair-pilot:local .

# After approval, from the allowlisted operator workstation.
# Load the operator variables from your secret manager.
cd backend
npm ci --omit=dev
node scripts/pilot-database.js --verify
node scripts/pilot-database.js --apply
```

`--verify` checks a TLS connection and a read transaction. `--apply` targets only `parkfair_pilot`. It creates collections and indexes, then creates the first administrator and approved inventory in one transaction. Reruns preserve the administrator and existing inventory. It rejects conflicting existing state and creates no residents, vehicles, cycles or allocations. Roll new indexes out separately after reviewing existing data. Clear bootstrap variables and revoke the temporary user after setup.

For Atlas failures, separate SRV/TXT lookup, access-list/TCP failures, TLS and authentication. Resolve the SRV records and test TCP to the returned targets. Test TLS with `openssl s_client -connect <SRV-target>:<port> -servername <SRV-target> -verify_hostname <SRV-target> -verify_return_error` using the standard trusted CA store. Check hostname, time, chain and inspection proxies. Re-run the Node verifier with the Atlas URI and confirm its auth source, user role and access list. Keep certificate and hostname verification enabled. [Atlas troubleshooting](https://www.mongodb.com/docs/atlas/troubleshoot-connection/) · [Render and Atlas](https://render.com/docs/connect-to-mongodb-atlas)

### Standalone mobile after approval

Link the project to the owner's Expo account. In **Project → Environment Variables → production** set the public hosted HTTPS API URL ending in `/api`. Restrict internal build links to authorized Expo users. Review the upload archive, media fallback, package and bundle IDs, Android signing-key custody and Apple team before building.

```powershell
cd mobile
npx eas-cli@latest build:configure
npx eas-cli@latest device:create
npx eas-cli@latest build --profile pilot --platform android
npx eas-cli@latest build --profile pilot --platform ios
```

Check quotas and potential charges before the build commands. Android produces an installable APK. iOS requires Apple Developer access, a distribution certificate and registered device UDIDs for an ad hoc IPA. Verify signed launches, auth, rendering and uploads on physical devices. [EAS internal distribution](https://docs.expo.dev/build/internal-distribution/) · [EAS environments](https://docs.expo.dev/eas/environment-variables/usage/) · [EAS upload exclusions](https://docs.expo.dev/build-reference/easignore/)

## Operational gaps and rollback

| Area | Remaining work |
| --- | --- |
| Activation and completion | Keep the pilot manual. Design a separately approved worker with IST timing, single-claim execution, retries, audit and monitoring. |
| Multi-cycle Excel and image intake | Current CSV/XLSX passes one revision for one cycle. Define multi-cycle staging and confirm OCR accuracy and privacy. |
| Expo push | Add approved device registration, credentials, opt-in and scoped delivery. Mock dispatch is test-only. |
| WhatsApp | Design user-initiated sharing with a preview and platform share UI. Assess official WhatsApp Business API consent, templates and provider operations separately. |
| Recovery and monitoring | Set recovery objectives. Establish encrypted database-only backups and an isolated restore drill. Monitor service readiness, auth failures and Atlas connections. Evaluate a shared limiter before scaling. [Atlas backups](https://www.mongodb.com/docs/atlas/backup-restore-cluster/) |
| Mobile distribution | Complete owner account setup and signing, then pass real-device checks and media approval before distribution. |

Record the last working commit and image before each deploy. Keep auto-deploy off and use **Render → service → Deploys → Rollback** to the last verified build if a release fails. Recheck environment, health and auth. Code rollback leaves Atlas data in place. For data recovery, preserve the current database and restore a known backup to an isolated target. Verify counts, indexes, roles and publications before an approved cutover. Retain prior signed mobile versions and recheck client/API compatibility before redistribution. [Render rollback](https://render.com/docs/rollbacks)

## Local verification

- All 41 backend tests passed against the isolated replica set. Frontend lint/build, mobile lint/typecheck, and the Linux Docker pilot build passed.
- The production image passed a separate local MongoDB TLS smoke test. The verifier rejected the untrusted certificate. Bootstrap and rerun left one administrator and 21 inventory addresses, including the isolated test address. Unique indexes persisted. The image served the SPA and API on a custom port and passed web cookie, native session, reset and schedule guard checks.
- Expo exported Android and iOS release bundles. Both contain the hosted API URL and omit the known local renderer and emulator endpoints, database URI and garage still. The pilot Docker image excludes local session files and review-only media.
- A redacted Gitleaks scan found no secrets in the tracked candidate text and configuration. A tracked-file inventory found no model file, signing key or private dotenv file. Asset and credential history outside the current tracked files was outside that scan.
- The prior Atlas TLS failure was not reproduced against Atlas. Atlas credentials and authentication, public ingress, signed installations and owner review of the media fallback remain approval gates.
