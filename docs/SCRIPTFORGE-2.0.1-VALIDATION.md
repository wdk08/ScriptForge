# ScriptForge 2.0.1 local implementation

## Confirmed failure paths

The former encoder JSON-serialized the entire editor document, including each
imported element's raw source provenance. This duplicates substantial text and
increases overhead versus newly typed documents. Its client-side UTF-8 cap was
750,000 bytes. A regression reproduces a legacy imported document exceeding this
cap while its new Fountain snapshot fits. `createCloudSync.flush` caught the error
without propagating it to `saveCloudCopy`, which returned a successful local record.
The library also hardcoded SAVED LOCALLY on originals and required a separate cloud
view/manual refresh; Save to cloud created a new ID every time. These are verified
code/reproduction findings, not a claim that a particular production user's stored
project was inspected. No production user documents were read or altered.

## Implemented

- Scoped settings.scriptForgeSync preference and setScriptForgeSync callable;
  new-account upload notice gates transfers; legacy accounts choose explicitly.
- Fresh cross-device preferences, first-choice-wins handling, independent shared
  settings, and no legacy timestamp/default/cache consent heuristic.
- One library; automatic discovery at sign-in, launch, reconnect and foreground.
- Stable account associations committed before migration; original records retained;
  semantic matching recognizes old cloud clones using existing element IDs.
- Bounded sequential migration and four-project upload batches; 2s debounce / 30s
  maximum wait; unchanged snapshot suppression; bounded transient backoff.
- Persistent pending saves/deletes and permanent-error blocking with explicit retry.
- Exact UTF-8 Fountain plus separate essential metadata, legacy JSON read migration,
  compact text ranges and structural consistency validation. No content JSON fallback.
- Small accessible cloud icons with touch/click details, last sync, errors and retry.
- Revision conflicts preserve both versions; account switch freezes the old editor,
  flushes its captured repository, hides private content and returns to the library.
- Local autosaving never awaits cloud writes. Enabling sync while a local editor is
  open mirrors subsequent saves without resetting its cursor or undo history.
- Remote changes defer replacement while a document is open. Local edits then use
  normal revision conflict handling; returning to the library can refresh the copy.
- If an original legacy tab and its cloud mirror both changed, retain a separately
  labeled recovered copy requiring explicit retry, preserving the other version.

## Measured storage

Synthetic scripts use real screenplay elements and explicit page breaks. Browser
layout measured exactly 100, 200, 300 pages. All three uploaded/downloaded through
the real unchanged emulator rules, not a mocked cloud API. Values are UTF-8 bytes.

| Pages | Old full JSON | Fountain | Essential metadata | Complete new snapshot | Chunks |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 | 537,557 | 118,392 | 63,361 | 181,834 | 4 |
| 200 | 1,078,457 | 236,792 | 127,761 | 364,634 | 6 |
| 300 | 1,619,357 | 355,192 | 192,161 | 547,434 | 7 |

These are representative fixtures, not a guarantee that any 300-page document
fits: dense text, long notes and metadata can exceed the retained 750,000-byte
limit. Oversize errors retain complete local recovery and explain the limit.

## Remaining limitations / release gate

Both earlier backend blockers are resolved against the updated local backend.
See SCRIPTFORGE-2.0.1-BACKEND.md for the integrated preference and tombstone
contracts. The project owner has confirmed the backend deployment and production
verification; this frontend preflight does not independently test live accounts. Imported Piper model files remain device-local; synced voice assignments
preserve IDs/settings but users must import matching models on another device.

Tests use isolated Firebase emulators and separate browser contexts for device
simulation. This is not a claim of live production cross-device/native Google
sign-in testing or installed-app update testing. No Rust, PDF, Table Read, Firebase
configuration, infrastructure, updater, release/version metadata or signing changes.
No native installer was built and no production service was deployed.

Previous-stage validation: 483 unit tests passed; 187 existing browser tests passed (3 optional
voice-model tests skipped); 12 emulator scenarios passed across the full suite
and the focused final library-management run; 5 production-browser checks passed.
JavaScript syntax, public-source audit, production web and desktop asset builds
passed. The isolated macOS Dev app compiled/launched and its native Fountain/PDF
smoke check reported success. This was a guest native smoke check, not live
production cloud authentication or installed-update validation. Browser PDF/emoji
regressions verify unchanged export behavior; available fonts can still limit
particular scripts/glyphs without modifying source text. Three optional real Piper
voice-model tests require locally installed fixtures and remain optional/skipped.

## Scoped-contract follow-up validation

The current integration adds default-notice gating, explicit legacy choice,
first-choice-wins behavior, fresh cross-device opt-outs, unavailable-settings
safety, and discoverable/current and known legacy deletion markers. It also
fixes editor navigation interrupting account registration/profile creation.
Final results: 486 unit tests, all 17 updated-backend emulator integration tests,
187 browser regressions (3 optional voice-model tests skipped), and 5 production
browser tests passed. Production web and desktop frontend asset builds passed.
JavaScript syntax and the public-source audit also passed. All Firebase integration tests target isolated demo-forgestudios emulators,
not production. No version bump, commit, push, release or deployment is performed.

## Final release preflight — 2026-12-05

- Reviewed pending frontend integration and Fountain exporter changes; production
  Firebase app configuration, application identifiers, updater/signing settings,
  release workflows and version metadata are unchanged (2.0.0 until the owner runs
  the release command). No credentials, emulator state or screenplay copies are
  included; the public-source audit reports zero findings.
- 496 unit tests passed; JavaScript syntax and production release configuration
  checks passed.
- 190 browser regressions passed; three optional real voice-model tests skipped.
- All five production-browser checks passed using installed Chrome.
- Production web and desktop frontend asset builds passed. These are not native
  installer builds or installed-update tests.
- The local emulator run needs the existing Java runtime and backend-required
  Node 22. With host Node 20, 15 integration tests passed and the two PDF-publishing
  tests failed because Promise.withResolvers is unavailable. Both failed tests
  then passed under Node 22 (2/2), completing all 17 integration scenarios. No
  backend or frontend workaround was introduced.
- Read-only comparison across all 26 development library records confirmed
  identical Fountain output and cloud payloads after the equivalent-conversion
  warning adjustment. The earlier actual application export/reimport validation
  remains applicable; original screenplays were not modified.

Production backend deployment/verification is owner-confirmed. This preflight
does not claim live cross-device or native Google sign-in testing. Imported voices
remain device-local and the 750,000-byte cloud snapshot cap remains in place.
No release, tag, version bump or Hosting deployment is performed by this task.
