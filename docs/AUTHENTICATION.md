# ScriptForge authentication — local 2.0.2 candidate

Version metadata remains 2.0.1. This work does not deploy or change production
Firebase, OAuth settings, credentials, app identifiers, storage or release setup.

## Investigation and limits of the diagnosis

The root transport defect is in `forge_auth.rs`: its TCP listener polls in
nonblocking mode, and macOS inherits O_NONBLOCK on accepted connections. The
handler set a read timeout but did not switch the accepted stream to blocking.
When a browser preconnected, or its HTTP request arrived slightly later, the first
read returned WouldBlock; the handler treated it as an error and dropped the
connection. The real Rust callback browser test reproduced
`net::ERR_SOCKET_NOT_CONNECTED`. A deterministic delayed-request native regression
failed before the fix; a separate loopback OS diagnostic confirmed inherited
O_NONBLOCK on this Mac. The handler now explicitly selects blocking mode before
using its existing bounded read timeout. The listener itself stays nonblocking
for cancellation/deadline polling.

The visible dead-button behavior was compounded by the old page importing the SDK
and awaiting `setPersistence` before registering its handler. Its button remained
enabled and setup had no visible error handling. A dropped SDK connection could
therefore leave a button with no action. The initial isolated JavaScript probes
worked in Chrome and WebKit because they used a normal HTTP server; they did not
exercise the defective Rust transport. Initialization/module-failure tests also
confirm this silent UI path. The updated loading/error/cancel UI avoids it.

The updated actual Rust HTTP callback, macOS system-browser launcher and production
Firebase SDK reached Google's `/v3/signin/identifier` page in isolated Chrome.
No real account was selected and no production sign-in was completed. Read-only
Firebase client configuration returned HTTP 200 and already authorized localhost,
127.0.0.1, forge-62b54.firebaseapp.com and script-forgestudios.web.app (plus the
existing Forge app domains). No production settings needed changing during these
checks. Private OAuth client settings were not read or modified.

## Password form contract

Sign-in and registration provide independent, accessible Show/Hide controls.
Passwords start hidden. Registration requires confirmation, reports mismatch
inline and blocks submission before any account-creation request. Short new
passwords have an inline explanation. Inputs have stable names, labels,
`current-password`/`new-password` autocomplete and described validation messages;
visibility toggles preserve values and do not submit the form. The email login
field uses `autocomplete=username` for password managers.

## Google flow reusable by ScribeForge and PlotForge

1. Prepare the main app's official Firebase SDK before enabling its Google
   control. On click, call `signInWithPopup` directly with the prepared API rather
   than delaying the popup behind an SDK import (browser user activation matters).
2. In native apps, `google-auth-start` binds only 127.0.0.1 on a random port and
   creates a fresh unpredictable path/state. Launch the system browser with the
   platform opener. An opener failure cancels and discards the flow.
3. The callback page starts disabled with a loading message. It loads the local
   `google-auth-bridge.js` and official bundled SDK, uses `initializeAuth` with
   `inMemoryPersistence` and `browserPopupRedirectResolver`, and catches setup
   failures with a visible Retry action. It never initializes persistent browser
   auth and then waits to switch it off. A bootstrap failure still permits Cancel.
4. The bridge obtains its public Firebase app config from the existing
   `forge-config.js`; avoid a second native hardcoded production configuration.
   Each app should supply its own registered web app configuration in the same
   existing Firebase project. Google uses the Firebase authDomain handler; for
   ScriptForge the expected handler is
   `https://forge-62b54.firebaseapp.com/__/auth/handler`.
5. A user click starts the official Google popup. Report blocked/closed popups,
   network and configuration errors in the page. Never bypass domain checks or
   use a WebView to collect Google passwords.
6. Send only `GoogleAuthProvider.credentialFromResult(result).idToken` to the
   same-origin secret `/credential` endpoint in a POST body. This is the Google
   credential, not a Firebase `user.getIdToken()` token. Never put credentials in
   URLs, logs, files, screenshots or local browser persistence.
7. The native listener checks exact Host, secret path and Origin, bounds request
   sizes, accepts one credential, then closes. No wildcard CORS is enabled.
   The main app polls using the state and calls official Firebase
   `signInWithCredential(GoogleAuthProvider.credential(idToken))`; Firebase verifies
   the credential. The main WebView retains its existing IndexedDB/local auth
   persistence with in-memory fallback; the temporary browser auth signs out.
8. Cancel in the callback is a secret-path/same-origin POST which terminates the
   listener. Closing the native auth dialog aborts polling and invokes native
   cancellation in `finally`. Starting another flow cancels the old one. The
   native deadline remains 180 seconds, with an earlier visible browser expiry.
   The credential is consumed once and flow state discarded. Closing the browser
   tab alone relies on cancellation from the app or the bounded deadline.

Shared implementation: `js/google-auth-bridge.js`, password helpers in
`js/forge-ui.js`, `googleSignIn` in `js/forge-account.js`, and
`src-tauri/src/forge_auth.rs`. No ScribeForge or PlotForge files were modified.

## Validation and manual acceptance

Automated coverage exercises the actual Rust callback HTTP server and Google Auth
emulator popup, credential handoff into Firebase, browser reload/session recovery,
password registration/sign-in, mismatched confirmation, independent visibility,
callback cancellation, secret/origin rejection, missing modules, initialization
errors, blocked popups and expiry. The native fixture is an ignored Rust test
invoked explicitly by the integration suite; it cannot run in production builds.
Emulator tests use demo-forgestudios only. Use Node 22 and Java, as required by the
existing backend emulator setup. Example for separate test ports:

```sh
SCRIPTFORGE_EMULATOR_PORT_OFFSET=9000 npm run forge:emulators -- 'npx playwright test --config=playwright.forge.config.js authentication.spec.js'
```

### Owner acceptance

The project owner reports manual authentication testing complete and approves
these fixes for release preparation. This acceptance is separate from the
recorded automated checks; detailed account/platform results were not supplied.
The following checklist is retained for reuse by other Forge apps and future
regressions, rather than as an outstanding approval request:


- Run the isolated macOS Dev app in live mode, sign in through the system browser
  with a real Google account, finish profile setup if needed, restart the Dev app
  and verify the same signed-in account. Do not infer native WebView persistence
  from the automated browser reload test. If native persistent storage is blocked,
  its existing in-memory fallback cannot persist across restarts.
- Repeat production browser sign-in at the Hosting site after approved deployment;
  check Safari popup/ITP behavior and Chrome. The deployed 2.0.1 site is unchanged
  by this local work. Test Windows native launch/handoff on Windows hardware/CI.
- Close the Google popup, use each Cancel control, retry after timeout and test
  offline initialization. Confirm no later credential can sign into a cancelled
  native flow. A successful emulator Google login does not validate real Google
  consent, account restrictions or a production credential exchange.

Official references:
- https://firebase.google.com/docs/auth/web/google-signin
- https://firebase.google.com/docs/auth/web/auth-state-persistence
- https://firebase.google.com/docs/auth/faq-and-troubleshooting

### Recorded results

- 517 unit tests passed.
- Existing browser regressions: 190 passed; 3 optional real voice-model tests
  skipped because their model fixtures are not installed.
- All 6 final authentication scenarios passed against isolated emulators.
- Real Rust callback/Google-emulator credential handoff repeated 3/3 successfully
  after the socket fix.
- 4 focused native Rust tests passed, including delayed HTTP, secret/origin
  rejection and cancellation. The opt-in fixture was exercised separately by
  browser tests; it is normally ignored by the unit runner.
- Syntax checks, production web and desktop frontend asset builds passed. The
  Rust test build compiled native authentication code; no installer was packaged.
- Public-source audit reported no findings. No production configuration or
  version metadata changed. No deployment or release was performed; the owner
  subsequently authorized committing and pushing the approved changes.
