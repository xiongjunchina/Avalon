# Blank-page, layout and web recovery verification

Date: 2026-12-09. Scope: implementation plan Task 4; R02/R07/R08/R09/R11/R12/R13/R14/R17. No ECS deployment, production account access, database writes, Docker or WeChat upload was performed.

## Confirmed defect and repair

The pre-repair production build alternated between 344px and 329px of player-area width on a 360px desktop viewport as the document scrollbar appeared/disappeared. Eleven-player team voting alternated 428px/296px high; twelve-player proposing alternated 376px/296px. An unfitted search removed the measured style, reinstating the old CSS ring. This is an independently reproduced defect; it does **not** establish the cause of the reported original eight-player games.

Only live/result game pages now suppress the scrollbar's layout track using a controlled document class. Touch, wheel, keyboard and programmatic scrolling remain enabled, and the class is removed when leaving the game. This deliberately retains the existing 35-degree orbit, matching table angle, readable card size and first-paint layout; it does not broaden the angle exception or reduce text size.

The fitter retains its contour seeds and collision-checked monotone sampling, removes combinatorial beam expansion, skips equivalent candidates once both radius and vertical margins have saturated, caps sampling per permitted angle, and caches successful and unsuccessful results. Natural arena growth remains available and actions follow the actual returned height.

ResizeObserver is optional; initial, phase, font-ready and window-resize measurements remain. A missing native dialog API opens the same overlay with keyboard containment/Escape and focus restoration. A render error leaves an accessible retry/reload panel and preserves the original Error and React component stack in console diagnostics.

Static `/assets/`, `/art/` and `/audio/` requests now use exclusive file handlers at root and `/avalon/`; missing files return 404/no-store, rather than cached index.html. The current portal generator reverse-proxies to this gateway; `runtime.py` does not generate another static-file handler requiring a parallel change.

## Focused test evidence

- Red: `arena-recovery.test.ts` reproduced the old 11-player search at 1672ms and an impossible-width search at 495ms. New regression limits use **process CPU time**, avoiding false failures from parallel test-process scheduling; the original seconds-long search still exceeds the 250ms CPU budget.
- Green: `arena-recovery.test.ts` (2), `browser-recovery.test.ts` (3), existing `tilted-table-layout.test.ts` (3), `web-arena-emphasis.test.ts` (5), and `mobile-core-layout.test.ts` (7). These cover collision/readability, unchanged angles, actual card rows, natural arena height, fallbacks and error recovery.
- `static-assets.test.mjs`: both tests passed with official Caddy v2.10.2 on temporary loopback ports. Real HTTP checked missing JS/art/audio at both roots (404/no-store), an existing JS file (200/JavaScript/one-day cache), and valid SPA routes (200/no-cache). Servers self-cleaned after the tests.
- Typecheck passed during integration. Production rendering used real bundled React, CSS, artwork and fonts, with all API/WebSocket traffic isolated behind synthetic mocks. No real recovery key was generated or copied.

## Production-render observations

| State | Actual player width/height | Resize callbacks | Growth during observation | Longest task |
| --- | --- | --- | --- | --- |
| Classic 8, 360×720, proposing → team vote → mission | 344px / 364 → 383 → 356px | 3 → 4 → 5 | 0 | 93ms |
| Classic 11, 360×720, team vote | 344px / 428px | 3 | 0 | 110ms |
| Classic 12, 360×720, proposing | 344px / 376px | 3 | 0 | 52ms |
| Brawl 12, 393×650, proposing → result | 377px / 398 → 397px | 3 → 5 | 0 | 586ms |

All captured player-layout commits were measured perspective scenes, without the old pending/unfitted ring. Missing ResizeObserver and missing showModal both retained the actual team-vote UI without a page error. Injecting a render exception showed recovery controls; replacing the invalid fixture and clicking retry restored the game. Leaving each case removed the document class. Scroll tests moved short pages by 35.5px/98.5px/469px as applicable, and separately confirmed PageDown and wheel input.

Task 4 production-render bundle: `index-DySHGdpL.js` SHA-256 `8f0d07b51deb9a312f551e945dbe7b7724ce499e2f4b65d3e2a7e05fc9940d0c`; CSS `index-BqGUWcph.css` SHA-256 `0404844dc6e078723761e1641fc9856f4af6e7a5b9c4813785edbd640c14604e`. Later integration builds changed entry/account code; these layout sources were unchanged.

## Entry/account integration rendering

Entry new-user and explicit-recovery tabs, plus AccountRecovery expanded/generated/hidden/copy states, were rendered at 320px, 393px and 1280px. Controls stayed inside their panels with no horizontal document overflow. Generated keys were synthetic 43-character test values; screenshots use password masking.

On all three widths, an external account-change marker removed the old game and private identity dialog immediately. Explicit confirmation then applied only the new viewer's room projection. A pageshow with a different `/me` identity paused the page. Takeover alerts were visible, and recovery requested `/me`, then the room, then opened the socket.

A delayed post-registration `/me` response released after an external storage marker did not enter the old account: the entry dialog and cancellation notice remained. The same registration without an external change entered normally, confirming its own announcement was not incorrectly cancelled.

Final integration-style spot checks: the 320px entry tabs are single-line “新玩家” / “恢复账号”. The final 393px masked recovery input computed background is `rgb(255, 250, 240)` and foreground `rgb(53, 39, 31)`, width 297px, with no page errors. This final screenshot used `index-DhiBKUJ3.js` / `index-B7Mj3rTf.css`.

Machine observations: `layout-results.json`, `web-entry-recovery-results.json`, `web-account-sync-results.json`, `web-entry-race-results.json`, `web-final-style-results.json`. Screenshots are adjacent in this directory. Real iOS/Android browsers and WeChat-device acceptance remain unverified by this desktop render pass; the original eight-player persistent-blank incident is not claimed reproduced.
