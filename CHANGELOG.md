# Changelog

## Unreleased — planned 2.0.2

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

Application version metadata remains 2.0.1 until the manual release command runs.
