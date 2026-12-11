# Account isolation and recovery implementation plan

> 2026-12-11 资料清理说明：本文引用的取证产物已按确认清单从当前版本删除；历史验证结论保留，不代表本轮重新验收。原路径仅用于识别历史记录；后续应使用保留脚本在仓库外生成新证据。

> For agentic workers: use the existing debugging evidence, implement independent tasks in parallel, and retain tests that reproduce each defect.

**Goal:** Stop public player IDs granting account access, keep browser identity and private game projections consistent, and repair confirmed causes of stale actions and blank pages.

**Architecture:** Use the existing hashed recovery credential field for private account recovery. Public room numbers and player IDs remain separate identifiers. Bind every private room view and socket to the expected user. Preserve valid current sessions; old saved public IDs alone cannot restore accounts. Keep explicit connection takeover semantics, clear pending actions, and explain recovery to the user. Fix browser compatibility and layout feedback without changing game rules.

**Tech stack:** Existing TypeScript, Fastify, PostgreSQL, React, WeChat Canvas and Node test runner. No new runtime dependency.

**Authorization:** User requested these fixes after the incident analysis. Implement and push the repair branch. No ECS deployment, database edits, WeChat upload, review submission or publication. Existing unrelated changes stay intact. Use `codex/account-isolation-and-sync` because pushing main can trigger automatic ECS deployment.

## Constraints and verification

- Relevant tests only; preserve red/green evidence, no repeat of unchanged checks.
- R02/R07/R08/R09/R17/R29: clear account and room labels, readable feedback, no private view from a different account. R11/R12/R13: stable player layout and compact action placement. Read the shared UI skill; test results and render evidence separately.
- Real affected web renders at narrow/mobile and desktop widths; WeChat changes get targeted Canvas checks and remain pending real-device acceptance.
- Existing sessions retain access. New guests receive a private recovery key saved on their device. A valid session can explicitly replace its recovery key; public ID alone cannot recover any account. Previously shared sessions cannot prove historical ownership and must not trigger an automatic account reassignment.

## Task 1 — Server account credentials

- [x] Add failing route/store tests: public code denied, wrong key denied, correct key succeeds, expected-user mismatch denied, same authenticated account can continue, explicit credential replacement invalidates older credentials and other sessions.
- [x] Issue a random private recovery key for new guest accounts and store only its hash in `users.recovery_hash`; preserve registration retry behavior without silently rotating the key.
- [x] Require key or a valid session for the same account at `/sessions/switch`. Add authenticated `POST /me/recovery` with `expectedUserId` returning `{userId,recoveryCode}` and replacing the hash. Do not expose credentials through room/member/user views.
- [x] Adapt directly affected integration tests and run isolated route/store tests; state PostgreSQL integration limits if unavailable.

## Task 2 — Browser identity and transport

- [x] Add failing tests for wrong private projection on start/reconnect and pending command after takeover.
- [x] Add `RoomView.viewerId` on authenticated views, expected-user socket validation, reject mismatched projections before applying them.
- [x] Synchronize account changes across tabs and before connection recovery; stop old transports and clear private/modal/action state. Clear pending actions on takeover and make conflict recovery conspicuous.
- [x] Verify normal distinct-account phase updates and recovery behavior.

## Task 3 — Entry and credential UI (web and WeChat)

- [x] Add failing entry tests proving nickname never implicitly logs into a saved account; public ID without proof cannot restore an identity.
- [x] Save recovery keys separately from public profile data; preserve them across profile edits and player renumbering. Restore using explicit ID/key or a valid current session; validate `/me` matches the identity just authenticated.
- [x] Label room number, public player ID and private key distinctly. New users enter only a nickname; returning users explicitly recover. Add authenticated key generation/copy in account settings and update misleading copy in both clients.
- [x] Verify current-client retry, credential persistence and invitation context; render the changed forms.

## Task 4 — Confirmed blank-page and layout defects

- [x] Reproduce and test absent ResizeObserver/dialog APIs, missing-static-resource handling, and 11/12-player width/scrollbar feedback.
- [x] Add safe dialog and observer fallbacks, recoverable render-error UI, and static-resource 404/no-store handling. Stabilize layout measurement without restoring first-paint shrink or new empty space.
- [x] Use the existing production-bundle incident fixtures for targeted 8-player stages and the failing 11/12-player widths. Do not claim the original 8-player outage has been reconstructed without original state/logs.

## Integration and delivery

- [x] Review interfaces and security failure paths; typecheck/build once after integration; run only affected tests.
- [x] Record actual rendering, remaining original-incident uncertainty and pending device/user acceptance.
- [x] Commit only this repair's files, push the repair branch, report commit and deployment status accurately.

## Delivery notes

Implemented tasks and focused checks are recorded in `docs/security-session-fixes-20261209/README.md`. Real PostgreSQL concurrency and real-device acceptance remain pending; the original eight-player outage is not claimed fully reconstructed. This checklist marks code and scoped local verification, not deployment or user acceptance.
