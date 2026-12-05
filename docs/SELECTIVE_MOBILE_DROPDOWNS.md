# Selective mobile dropdown redesign

## Scope and inspection

The supplied Android screenshot shows the native white language selection dialog. Source inspection confirmed native `<select>` controls for the header language, Settings interface language and Settings reading language. Only these three language controls were opted into the existing themed selection dialog on viewports ≤767px.

Other Settings selects, existing Reader dialogs/popovers and the dedicated Color Picker retain their current implementation. This is not a global replacement of selects.

## Implementation

- `src/components/MobileNativeSelect.jsx`: explicitly scoped responsive adapter; mobile uses the existing `ReaderSelection`, desktop returns the original native select markup. Server rendering safely falls back to native markup.
- `src/app/App.jsx`: opt in the header language selector, preserving values, labels and settings callback.
- `src/modules/settings/Settings.jsx`: opt in only `uiLanguage` and `readingLanguage`; preserve existing callbacks and persistence.
- `src/modules/reading/ReaderSelection.jsx`: allow the original trigger class/title and an optional hidden duplicate label. Existing dialog keyboard navigation, selection semantics, cancellation and focus restoration are reused.
- `src/modules/reading/Reading.jsx` and `mobile.css`: share the existing approved dialog styles through `reader-selection-scope`. Reader receives the same styles; language controls resolve colors from the application theme. All new visual rules are inside the ≤767px media query.

No dependencies, data models, Reader Engine or persistence algorithms were changed.

## Verification

- Full suite: **387/387 tests**, 26 files passed. New tests cover selective opt-in, unchanged adjacent native select, selection callbacks/focus, cancellation and desktop native fallback.
- Production build: passed; existing bundle-size advisory remains.
- Browser at 390×844: custom header language dialog, themed appearance and no horizontal overflow. Three opted-in controls coexist with six untouched native selects on Settings.
- English selection survives reload. Arabic selection switches the document to RTL; the open Arabic language dialog has no horizontal overflow.
- At **768, 1024, 1280 and 1440px**, the header is a native `SELECT`, there are nine native selects and zero mobile selection scopes. Recorded in `selective-dropdowns/desktop-checks.json`.
- Evidence: `selective-dropdowns/language.jpg`, `selective-dropdowns/language-rtl.jpg`.
- `git diff --check`: passed.

Desktop verification here checks native markup and responsive isolation; a new before/after pixel comparison was not performed. Physical Android system-dialog behavior was identified from the supplied screenshot; interaction verification used the browser mobile viewport.

## Follow-up — Appearance and equivalent native lists

The new supplied screenshot identifies the native `theme` select. The mobile Settings screen was inspected before changing it: six remaining native selects were present. Library filters, Statistics filters and GoalEditor were also opened and inspected; their selection controls used the same native `SELECT` implementation outside the Reader selection context.

Additional explicit opt-ins (13 controls):

| Screen/component | Controls | Files |
| --- | --- | --- |
| Settings | Theme, font size, line height, text width | `src/modules/settings/Settings.jsx` |
| Settings / ReadingSurfaceControls | Surface preset, text color mode | `src/modules/reading/ReadingSurfaceControls.jsx` |
| Library filters | Language, difficulty, category | `src/modules/library/Library.jsx` |
| Statistics filters | Language, history document | `src/modules/statistics/Statistics.jsx` |
| GoalEditor | Period, metric | `src/modules/goals/Goals.jsx` |

The shared surface controls have an explicit Settings-only opt-in. Reader usage retains its existing Select/context path. Background cards, Library filter disclosure and document actions, tabs, dialogs themselves and Color Picker were not redesigned. No global `Select` behavior or CSS was changed in this follow-up. Settings numeric coercion and all original callbacks remain intact.

Other source locations reviewed: `TextEditor.jsx`, App import-language confirmation and Comprehension Arabic display use native selects outside Reader; these conditional flows were not visually verified or changed in this pass. Existing Reader selectors already use the approved dialog and are preserved.

Verification: **389/389 tests**, production build passed, `git diff --check` passed. Two new integration tests cover Settings theme/numeric callbacks and all eight native Settings selects on Desktop. Browser: Light/Dark theme dialog; Library difficulty dialog; Statistics language dialog; nested GoalEditor period selection updates the original form. Settings at 390px has nine custom controls including the header, zero native selects and no root overflow. At 768/1024/1280/1440px it retains nine native selects including the header and zero mobile wrappers. Evidence: `selective-dropdowns/theme-dark.jpg`, `selective-dropdowns/theme-desktop-checks.json`. No new pixel comparison or physical Android test was performed.
