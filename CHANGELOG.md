# Changelog

## 2.0.3

### Added

- Scene navigator actions for copying and cutting Fountain scenes, moving scenes
  up/down or before/after a destination, selecting complete scenes, editing
  headings, and confirmed deletion, including mobile long-press access.
- Account-scoped synchronization recovery snapshots and focused review of
  overlapping changes instead of routine whole-version conflict dialogs.

### Fixed

- Combined bold, italic and underline formatting, including delimiter boundaries
  between words, intentional literal asterisks, selection and undo/redo.
- Native autocorrect and null-data text replacement, dictation/composition
  reconciliation, and unnecessary page DOM replacement after canceled input.
- Concurrent cloud edits now merge against their confirmed baseline, preserving
  scene and dialogue grouping, stable IDs, cursor position and editor history.
- Legacy original tabs reconcile with their cloud mirrors without creating
  duplicate projects; remote text is excluded from local writing statistics.

### Improved

- Phones open with the scene navigator collapsed while retaining its toggle,
  pagination, intentional pinch zoom, safe-area support and keyboard dismissal.
- Refined ForgeStudios library/editor controls and cloud-status presentation,
  keeping local recovery distinct from exported Fountain files and backups.
- Durable cloud reconciliation retries, local revision checks and recovery
  protection for offline changes, account switching and remote deletions.
- Update notices, pre-install persistence safeguards and release checks for
  newer stable versions and validated signed updater assets.

Existing Fountain UTF-8 storage, project compatibility, Table Reads, PDF export,
production application identity and signed updater configuration are retained.

## 2.0.2

### Fixed

- Fixed intermittent desktop Google sign-in failures on macOS caused by the
  localhost callback closing nonblocking connections before HTTP requests arrived.
- Prevented silent Google sign-in startup failures; added visible loading,
  retry, popup-error, cancellation and expiry feedback.
- Cleaned up native authentication listeners when browser launch fails or the
  sign-in dialog is cancelled.

### Improved

- Added independent Show/Hide controls to sign-in, registration and password
  confirmation fields. Passwords remain hidden by default.
- Added required registration password confirmation and inline validation for
  missing, short or mismatched passwords before account creation.
- Improved password-manager autofill compatibility and accessible field labels.
- Kept the temporary Google callback session memory-only and preserved the
  existing secret-path, same-origin and one-time credential safeguards.
