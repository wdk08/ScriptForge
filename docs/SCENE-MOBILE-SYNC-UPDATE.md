# Scene management, inline formatting, mobile input and cloud merging

Local implementation prepared for v2.0.3. No release, backend deployment, IAM change, or sibling-application modification is required.

## Scene navigator

Right-click, Shift+F10, or touch-and-hold a scene for Copy/Cut Scene, Move Up/Down/To, Select Entire Scene, Edit Heading, and confirmed Delete Scene. There is no Duplicate action. A scene includes its heading and every element up to the next scene heading, including dual dialogue, notes and separators. Clipboard data uses the existing Fountain serializer. Cut removes content only after copying succeeds and verifies that deletion completed. A denied/unavailable clipboard leaves the screenplay intact and reports an error.

Moves preserve element IDs and complete scene blocks. Modifications use existing editor history, numbering and pagination. Dialogs refuse stale document snapshots. Existing navigation and dragging are retained.

## Inline formatting

Balanced delimiter runs replace the ambiguous greedy inline parser. Serialization carries shared style prefixes across interior whitespace, but never reopens a delimiter on whitespace. This fixes both italic typing followed by bold and transitions among bold, italic, underline and plain words. Intentional escaped asterisks remain literal. Regression coverage includes all 512 three-character and all 512 three-word style combinations, selection/typing shortcuts, undo/redo, recovery, Fountain reimport and PDF styles.

## Phone input

Coarse-pointer screens at most 720 CSS pixels wide open with the navigator collapsed regardless of a saved desktop preference. It can be reopened normally. Desktop/tablet preference behavior is retained.

Cancelable input uses the structured document model. Browser-owned, noncancelable or null-data corrections are reconciled from the actual changed fragment using Unicode-safe replacement ranges. Composition cancellation restores only affected page DOM. Visual viewport changes and safe areas constrain the editor while intentional pinch zoom remains browser-owned. A Dismiss keyboard control blurs the editor without refocusing it during the resize callback.

Browser automation covers synthetic corrections, dictation/composition and viewport changes in Chromium and WebKit. Physical iPhone/Android keyboards, predictive text, dictation providers, standalone PWA chrome and future native mobile shells still require device testing. Browser/OS accessory bars cannot be universally hidden. Clipboard availability remains subject to browser permissions.

## Automatic cloud reconciliation

The JSON three-way merge is adapted from PlotForge's current `js/forge/merge.js`; sibling files were only read. ScriptForge adds semantic inline-text merging, element-type safety, derived scene numbering, and stable insertion ordering so concurrent scene or cue/dialogue blocks are not interleaved.

The confirmed cloud chunks are the shared baseline. Disjoint element, metadata and nonoverlapping text changes merge; ambiguous edits, delete-versus-edit, incompatible types and incompatible ordering require explicit choices. Missing baselines require conservative review. No routine Keep Both/Use Cloud dialog or automatic duplicate project is created. Legacy original tabs use their mirrored baseline and the same merge engine.

Before resolving a change, account-scoped local storage retains complete local/cloud/baseline states. Review offers a recovery download; successful automatic merges also expose Recovery snapshots in the cloud indicator's details. Recovery JSON is local and separate from exported Fountain files, backups and cloud projects. Recovery snapshots are retained without automatic pruning; insufficient local storage stops reconciliation before content replacement.

The open editor flushes local work, briefly locks during application, maps its cursor by stable IDs and adopts the merge as an undoable edit. Remote additions do not count as local writing statistics. Compare-and-swap protects local writes; authenticated cloud revision checks protect uploads. Stale acknowledgements cannot regress a newer baseline. Recoverable failures retain a durable reconciliation queue and use bounded exponential retry delays. Account switching, remote tombstones and true conflicts preserve local work.

### Backend compatibility

The existing backend contract is sufficient: authenticated owner-scoped project reads, consistent chunk snapshots, parent revision increments and transactional stale-revision rejection. Existing tombstones and ScriptForge-specific sync preferences remain in use. Fountain UTF-8 storage/envelope and the existing eight-chunk limit are unchanged. No backend change or deployment is needed.

## Validation

- Unit suite: 543 passed, including Fountain, editing, pagination, recovery, merge races/retries, writing statistics, Table Read and updater regressions.
- Complete Chromium editor suite: 201 passed; three optional real-model voice tests skipped because their model fixtures were not configured.
- Focused WebKit suite: six passed (input, phone viewport/navigator, scene moves and formatting/export).
- Production web suite: five passed.
- Local Firebase emulator integration: all 21 unique scenarios passed across the main run and focused reruns. One existing offline restart test was corrected to await the actual recovery commit rather than treating the network status Offline as confirmation of persistence. New cases cover real revision conflicts, overlap approval inside an editor, two independent offline/online browser devices, cursor/history preservation and recovery snapshots.
- JavaScript syntax checks and both production web/desktop frontend asset builds passed. No installers were packaged and no installed native update or physical-device test was performed.

The local backend emulators ran only against `demo-forgestudios`, using isolated ports. Backend code was read but not modified. The installed Node 23 runtime was used for emulator tests because the backend requests Node 22 and the default frontend runtime is Node 20; this emitted an emulator runtime-version warning. Existing unit and frontend build checks used Node 20.
