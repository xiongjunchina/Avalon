# Eight-player blank-page compatibility investigation

Date: 2026-12-09. Scope: the existing web entry → eight-player proposing → team vote → mission UI. Requirements: R07/R17/R29 (usable recovery, accurate stages and private per-viewer projection). No production API requests, account creation, database writes, Docker startup or WeChat upload were made by this investigation.

## Confirmed defect

Some embedded browsers can load ES modules but do not implement `Array.prototype.at`. The live game immediately evaluates `g.rounds.at(-1)` in `GamePanel.tsx:106`; vote dialogs and the shared layout/game helpers also use it. Removing this API reproduced the original exception using the real eight-player projected game and actual GamePanel render:

```
TypeError: g.rounds.at is not a function
    at GamePanel (.../apps/web/src/GamePanel.tsx:106:26)
```

This explains a reproducible class of “entry works, entering a game fails” errors. It does not prove the missing API existed on the users' original devices in games f52fa389/c9553741. Their exact persistent-blank incident remains unconfirmed without device traces.

## Minimal repair

The web entry now imports `array-at-compat.ts` before the application modules. It only installs the missing Array.at method, preserves a native method, supports the positive/negative/fractional/out-of-range indexes used by the game and hides the method from enumeration. No game rule, layout, identity or vote data behavior is changed. The prior error boundary and other recovery fixes remain.

## Checks

- Regression was first red because the compatibility initializer did not exist; the independent pre-repair real GamePanel render threw the exception above.
- `node --import tsx --test apps/web/test/array-at-compat.test.ts apps/web/test/browser-recovery.test.ts`: 5 passed. The new tests verify actual eight-player markup without native Array.at, fallback index behavior/non-enumeration, and retaining a native implementation.
- `npm run typecheck`: passed after integration with the concurrent socket repair.
- `git diff --check`: passed. Only the entry import, compatibility helper and its focused tests were changed in this task.

## Actual browser render

An ephemeral 127.0.0.1-only page bundled the real application entry, React components, CSS, local fonts and artwork. `Array.prototype.at` was deleted before entry execution. All API responses and WebSockets were in-memory synthetic fixtures; the browser requested only the fixture's GET /system/announcement, /me, /friends and /rooms/compat-browser-room paths. There was no backend or database behind these fixtures.

Before the compatibility import, the eight-player view reached the existing error-boundary recovery panel (`array-at-before-393.png`), with Array.at still undefined. After repair, Array.at was a function before rendering; 393×844 and 1280×800 traversed proposing → team_vote → mission without a pageerror or fallback panel. The phone showed seats 1–8, the actual vote dialog and the task-success controls. The images were inspected for readable stage controls and preservation of the existing layout.

Evidence: `array-at-render-results.json`; `array-at-proposing-393.png`, `array-at-vote-393.png`, `array-at-mission-393.png`, `array-at-vote-1280.png`.

This is Chromium compatibility fault injection with the actual web entry. It is not an old-Android/iOS/WeChat device acceptance, nor a claim that every original eight-player fault has been reproduced. Existing unchanged 11/12-player layout and ResizeObserver/dialog rendering evidence was reused; no unrelated feature regression was added.
