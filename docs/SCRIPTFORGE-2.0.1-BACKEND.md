# ScriptForge 2.0.1 — Backend Codex handoff

Status: frontend integration is prepared for release. No backend, IAM, Hosting,
functions deployment, billing or deployment-broker changes were made. All future
backend work must remain in Firebase project `forge-62b54`.

## Integration status

The two previous backend blockers are resolved in the updated local backend and
integrated by the frontend. The authoritative contract is
`backend/docs/frontend-integration.md` in the sibling backend project. This work
only reads that backend; it does not modify or deploy it.

## ScriptForge-specific synchronization preference

- Read only `settings.scriptForgeSync = {enabled: boolean, version: 1}` for the
  account's ScriptForge choice. The global config/client cloudSyncEnabled feature
  flag still pauses writes. The shared account cloudSyncEnabled setting is never
  used or changed by ScriptForge's preference flow.
- New private accounts have an enabled scoped default. Automatic uploads stay
  paused until the device presents and acknowledges its upload notice.
- Missing scoped settings on an existing account require a one-time explicit
  choice. Call `setScriptForgeSync({enabled, resolveLegacy:true})`; use the saved
  response because the first choice wins across devices. Later changes omit
  resolveLegacy. No timestamp heuristic or legacy boolean cache is used.
- Fresh owner settings are read after sign-in, reconnect, foreground/resume and
  opening settings. Cached resolved choices are UID-scoped for offline editing;
  unavailable online settings cannot authorize transfers from a stale default.
- Account changes pause the queue and discard private in-memory preferences. A
  settings write cannot be overridden by an older overlapping read.

## Deletion tombstones

The updated backend retains ownerUid, app, title, schemaVersion and createdAt,
advances revision, and sets deletedAt/updatedAt atomically. The owner can discover
and read the marker; content and member access remain revoked.

The frontend handles these markers before loading content. It archives clean
cached copies, preserves pending edits as a durable recoverable conflict, and
never infers deletion from missing query results. Known old markers without
indexed metadata receive a bounded, one-time owner read by cached cloud ID.
Restored/forked projects use a new cloud ID. Existing revisions, backups and
original local records are preserved.

## Production rollout requirement

The project owner confirmed that the updated backend rules and callables in
`forge-62b54` have been deployed and verified in production. This frontend
preflight tests the local backend contract; it does not independently exercise
production accounts or modify production data. This frontend task does not deploy infrastructure or modify IAM,
Hosting, billing, signing, release workflows or application versions. There are no
remaining local integration blockers from the two contracts above.

## Fountain content contract — no backend changes needed for current capacity

The existing generic content-chunk contract accepts this representation; actual
100/200/300-page create/download tests pass against the unchanged emulator rules.
Projects retain schemaVersion 1 and existing project/revision/security fields.
Stable `content/part-NNN` documents ordered by position contain:

1. Small JSON format header: format=scriptforge-fountain, schema=1, encoding=UTF-8,
   metadataParts=N.
2. N separate JSON metadata chunks (essential document properties/settings and
   compact element identities/types/attributes/text ranges, no screenplay text).
3. Remaining chunks: concatenated raw UTF-8 Fountain screenplay content.

Content exists only in the Fountain chunks. UTF-16 range offsets describe exact
JS strings, including manual breaks and incomplete draft structure that standalone
Fountain cannot encode. Readers validate the reconstructed Fountain against those
ranges before changing local recovery. No Unicode normalization occurs. Legacy
scriptforge-project JSON is read for migration only; new writes never use it.
Imported source provenance, duplicate raw text, diagnostics and pagination are
excluded. Published PDF snapshots are separate and are never updated by sync.

Old 2.0.0 clients reject the new format explicitly. Revision comparisons protect
stale cached editors from overwriting migrated projects. Deploy updated clients
before depending on their ability to open newly migrated cloud projects.

## Size limits and optional larger-project design

750,000 UTF-8 bytes is a protective ScriptForge CLIENT aggregate limit, not a
Firestore project-size rule. The API also caps each snapshot at eight chunks;
backend rules independently cap chunk text at 120,000. New chunks are capped at
100,000 UTF-8 bytes each, well below Firestore's 1 MiB per-document limit. The
aggregate client limit has NOT been increased. Metadata counts toward it.

For projects exceeding this capacity, an OPTIONAL coordinated backend update could
use existing managed `projectFile` uploads for an immutable `.fountain` object
(contentType text/plain; charset=utf-8), essential metadata and an authenticated
project manifest holding format, file ID, SHA-256, bytes and revision. Required:
owner/member authorization; existing reservation, per-file/per-account/global quota
checks; atomic compare-and-swap manifest update; hash/size validation; idempotent
retry/deduplication; old version retention and safe cleanup; deletion/quota
reconciliation; compatibility migration retaining old chunks until confirmation.
Reads download only changed manifests. This reduces Firestore writes for large
scripts but adds Storage operations/egress and potentially retained-version costs.
Do not bypass managed-upload quotas or expose public screenplay URLs. Do not
implement this, change infrastructure, or increase limits without separate review.

Reference: https://firebase.google.com/docs/firestore/quotas
