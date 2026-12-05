# ForgeStudios integration

ScriptForge remains version 1.2.2 during local development of the intended 2.0.0 update. The registered public configuration targets ScriptForge app `1:716457635259:web:9b78221cc60a64d566689e` in `forge-62b54`. It contains no administrative credentials. Firebase Analytics is unused.

## Development

Run from the ScriptForge project root.

- `npm run forge:emulators` runs the existing sibling backend's Auth, Firestore, Storage and Functions in a temporary configuration directory. It changes no sibling source. Install Java 21 and use Node 22.13 or newer, matching the backend runtime. The backend and its installed dependencies must be present at `../backend`.
- `npm run dev:browser` starts the isolated ScriptForge Dev frontend on `http://127.0.0.1:5179`. It always uses `demo-forgestudios` and the loopback emulator ports. Emulator failure never switches to production.
- `npm run dev:mac` launches the native Dev app without creating installers.
- `npm run dev:live` explicitly targets production and displays a persistent LIVE DEVELOPMENT warning. Use only after a separately approved production test. 
- `npm run test:forge` runs pure model regressions. `npx playwright test --config=playwright.forge.config.js` exercises the backend against a separate emulator range with offset 10000. Start it using `SCRIPTFORGE_EMULATOR_PORT_OFFSET=10000 npm run forge:emulators`. Tests seed synthetic accounts and flags only under `demo-forgestudios`. The offset is explicit to avoid disturbing other development apps on the standard ports.

Standard ports are Auth 9099, Firestore 8080, Functions 5001 and Storage 9199. Browser integration tests use 19099, 18080, 15001 and 19199. `scriptForgeEmulatorPorts` is an explicit test override with a hardcoded loopback host. No test uses production credentials or data.

## Local work, cloud copies and accounts

Local writing, Fountain/PDF export, native library storage, Table Read, voices, backups and the updater retain their existing paths. Existing local screenplays are never uploaded automatically. Save to cloud creates a separate, explicitly selected copy. Cloud projects appear below the local library and have separate controls.

The last successfully fetched public profile is cached in that account’s own database to permit opening its local recovery while offline. Authorization failures do not fall back to this cache.

Cloud records, pending edits and publication operations use databases scoped by environment and immutable Firebase UID. Cloud writing statistics and backup snapshots are also scoped. Signing out stops synchronization and hides an open cloud editor; it preserves that account's unsynchronized work for its next sign-in. Local screenplays remain local and available.

The versioned `scriptforge-project` JSON envelope stores the complete structured screenplay, including source provenance and document settings, across stable ordered text chunks. It contains no file handles, OS paths or credentials. The conservative initial limit is 750 KB/eight chunks, keeping atomic writes within security-rule lookup limits. This is distinct from the backend's 10 MB managed-file limit. Unknown schemas are rejected before opening.

Initial creation uses an atomic batch, because rules deny reading a nonexistent project. Subsequent writes use a transaction checking the parent's observed revision, changing only changed chunks and advancing each changed revision. A confirmed base is retained separately from local document revisions so background acknowledgement cannot invalidate local autosave. Synchronization waits approximately two seconds after local persistence, with a 30-second maximum wait and bounded retry for transient errors. Unchanged chunks/title skip writes. Recovery persists before network I/O. Conflict resolution preserves local changes, either in a new cloud project or in a local library copy before loading the cloud version.

## Publishing

Publish appears after Fountain/PDF in the editor Export menu. It uses the existing screenplay PDF generator and the backend's standalone PDF workflow, managed reservations, checksum deduplication and upload validation. It never exposes the editable JSON project to readers. Download permission defaults off. Publication updates require an explicit dialog submission; editing and cloud sync never invoke publishing.

Prepared IDs, request IDs, upload slots, uploaded file IDs and partial reader grants are retained per account and screenplay for retries. Publication associations are stored separately from the screenplay, so signing into another account cannot reuse an author's association. Publishing supports the backend's 10 MB and 300-page PDF limits. Covers are reduced to at most 1200 pixels and encoded locally before uploading. Reader results are bounded and searchable by username or display name, with followers, following and mutual scopes. Existing grants can be revoked independently.

## Backend and production prerequisites

No backend code or rules were changed. Deploy the existing backend's standalone PDF support and required indexes, enable the intended `config/client` feature flags, and verify its PDF renderer during a separately approved rollout before enabling production authoring. Missing flags disable writes. The backend enforces quotas and permissions.

Exact account storage usage cannot be read through current contracts. Usage counters and quota overrides are server-only. The interface displays the documented limits and quota errors, without inventing an exact meter. A bounded owner-authorized usage callable exposing used/reserved bytes and applicable limits is required for that remaining feature. The backend remains the authority for customized limits.

Enable email/password and Google providers and authorize the Firebase Hosting domain. Native Google authentication opens a short-lived random loopback URL in the system browser. A local Firebase web sign-in popup returns a Google identity credential, transferred once to the app over the same-origin loopback path and exchanged using the official Firebase credential API. Credentials are never written by Rust. Authorize `127.0.0.1` for this registered app and test browser popup/loopback behavior on each target OS before shipping. Browser OAuth providers enforce their own authorized-domain configuration.

Manual native checks are required for real Google sign-in in Safari/Chrome/Edge, cancellation, expiry, firewall/authorized-domain restrictions, and email account lifecycle on macOS/Windows. The native bridge can be compiled and tested locally without testing production OAuth. Test restarting an installed app with pending changes and update safety on each platform before 2.0.0. This task preserves the production app ID, updater public key/endpoints and release version.

## Firebase Hosting preparation

`firebase.json` prepares only site `script-forgestudios`, serving `dist/web` at `https://script-forgestudios.web.app`. Builds bundle the official Firebase SDK locally and inject production mode into web/desktop output. Development mode and fake accounts are never injected into those builds.

The existing GitHub Pages workflow stays available. The Firebase workflow is controlled by a repository activation variable. It requires `SCRIPTFORGE_FIREBASE_DEPLOY_ENABLED=true` and successful completion of Official release, followed by verification that a public stable release tag resolves to the same source commit. Ordinary commits do not deploy.

For a separately approved activation, configure a Google Workload Identity provider restricted to this repository, main branch and the `firebase-production` environment. Grant the deployment service account only the permissions needed for Firebase Hosting deployment. Configure GitHub environment secrets `FIREBASE_WORKLOAD_IDENTITY_PROVIDER` and `FIREBASE_DEPLOY_SERVICE_ACCOUNT`. Enable the environment approval policy if desired. Then enable the repository variable only after Firebase Hosting has been deployed and verified manually. No desktop installers enter Hosting or Storage. Keep Pages until the new site and all local/cloud workflows have passed rollout checks. A manual dispatch of this workflow checks OIDC authentication and Hosting permissions without deploying. Automatic deployments occur only after a matching stable release.

The public-source audit recognizes only the registered Firebase web API key in the two reviewed client configuration files. Other credential patterns remain blocked. Firebase web configuration is public application identification, with authorization enforced by Authentication, rules and backend checks.

The Google emulator popup requires Google’s static `apis.google.com` helper script. Tests allow that script only; all Firebase data endpoints remain local and production Firebase requests are blocked.

When another local emulator occupies the standard ports, start the test range with `SCRIPTFORGE_EMULATOR_PORT_OFFSET=10000 npm run forge:emulators` and use the same prefix for `npm run dev:browser` or `npm run dev:mac`. Development server reuse checks both Firebase mode and the explicit port offset. Production connections retain their fixed HTTPS endpoints.

Offline browser startup needs a previously available app shell or a local development server. The native app bundles its shell. No browser service worker or offline installation mechanism is introduced here.

GitHub Pages and Firebase Hosting use separate browser origins. Browser libraries and recovery do not automatically migrate between them. Export/import Fountain copies or keep native/local library copies before moving origins. If an old-origin recovery copy is needed after Pages retirement, temporarily restore that origin to export it; disabling Hosting does not erase the browser database.

Deployment identity setup must honor GitHub’s immutable OIDC subject setting. Read the repository’s OIDC subject configuration when creating the provider rather than assuming the legacy repository-name subject. The manual authentication check uses the project-qualified ScriptForge Hosting resource.

The sibling ForgeStudios launcher still references the old GitHub Pages URL. Updating that link and deploying that separate app requires a separate authorized change.
