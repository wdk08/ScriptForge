# Release ScriptForge

Start from a clean branch that includes `origin/main`. Install the locked npm dependencies and sign in with `gh auth login` using an account with write access to `wdk08/ScriptForge`.

```sh
npm run release
```

Choose patch, minor, major, or a custom stable version. The command uses the latest stable release as its starting point. It reads the version's notes from `releases/` if they exist, or prompts for a short note. Review the commits and type the requested confirmation. The command updates version metadata, validates the source, commits the release, pushes to `main`, and starts the existing official release workflow.

GitHub Actions builds and signs the macOS and Windows installers, validates updates, creates the tag, and publishes the release. The tag is created after validation, so leave it to the workflow. Track the run using the URL printed by the command.

- **Dirty or behind branch.** Commit or stash changes and integrate `origin/main` before retrying.
- **Local validation failed.** Fix the reported issue and review any version or notes edits before committing. You can then choose the same version if it is unpublished and has no tag.
- **Push or dispatch failed.** Check Git and GitHub CLI access. If the release commit already exists locally, the same version can be retried from that clean commit if no tag or published release exists.
- **Workflow failed with an unpublished draft.** Fix and commit the cause, then run `npm run release` and choose **custom** → the same version (for example, `2.0.1`). The command requires no local/remote tag and no active official release run, shows the draft-refresh warning, and dispatches with `refresh_draft=true` after confirmation. The workflow reuses the draft and rebuilds all installers, signatures, metadata and source archives from the corrected commit; old-commit packages are not reused. Published releases, prereleases and ambiguous drafts are blocked. Check updater signing secrets in GitHub Actions if signing fails.

For an attachment/API failure after all validation jobs pass, use **Resume verified
release publication** (`finalize-release.yml`) instead of rebuilding. Supply the
original Official release run ID, its exact app commit, the unchanged version,
and the requested confirmation. It requires the existing draft to target that
commit and all four original artifact groups to be unexpired. It verifies source,
checksums, installed-update/signature proofs, uploaded SHA-256 digests and updater
asset URLs. Identical assets are reused; only incomplete `starter` leftovers without a digest are
removed automatically after a fresh state check (GitHub may report a nonzero size). Different completed packages or ambiguous duplicates stop
publication. `publish` defaults to false so the draft can be repaired first.

Uploads retry transient API/network failures at most four times with exponential
backoff (normally 1, 2 and 4 seconds). Permission errors and content mismatches
fail immediately; long server-requested rate-limit waits stop rather than loop.
The recovery workflow does not compile installers and never mixes app commits.

If GitHub denies publication of an older app commit because workflow files differ
from current main, its Actions token may lack workflow-write permission. Do not
add credentials to source or weaken commit checks. After all asset/source checks
pass, an authorized maintainer can complete the guarded tag/publication step
using their existing GitHub identity. Recovery can then verify an already-public
matching release read-only (no uploads or replacements), preserving the original
artifact provenance and triggering the usual automatic Hosting verification.
