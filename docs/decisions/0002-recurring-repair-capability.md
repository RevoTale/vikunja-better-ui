# ADR-002: Repair recurring history without renewing twice

## Status

Accepted.

## Date

2026-08-12.

## Context

Completing a recurring task first asks Vikunja to renew the live task and then
creates the completed history snapshot described in ADR-001. Vikunja can renew
successfully while snapshot creation fails. Repeating the completion mutation
would renew the live task a second time and skip an occurrence.

## Decision

When renewal is confirmed but history is incomplete, return a repair-required
completion result with no completed task and a short-lived, signed,
session-bound repair capability. The UI explains that renewal already finished
and offers a repair action. That action reconciles or creates only the missing
snapshot; it never completes the live task again.

The capability contains only the minimum repair identity, is not stored by the
application, expires, and cannot be used from another session. The GraphQL
`completedTask` field is nullable because a repair-required outcome has no safe
completed snapshot to return yet.

## Consequences

- Retrying repair cannot advance recurrence a second time.
- The semantic outcome remains explicit to both the UI and API clients.
- A page reload can discard the in-memory repair action. The next completion
  still reconciles by the deterministic history key before creating anything.
- Repair capabilities must never be logged or exposed in URLs.

## Keep saved outcomes when copying links fails — 2026-12-28

- A user reported a skipped occurrence back in Today as an incomplete History
  entry. An interrupted link copy reproduces this state. The original cause of
  the interruption is unknown.
- The user wants the regular schedule preserved, the current Related links
  retained and a simple fix. This includes links to earlier History entries.
  No further reason for retaining those links was given.
- Complete and Skip now finish and verify the marked snapshot before copying
  links. This replaces the implementation that copied links while it was open.
  It keeps the existing recurrence, Skip and expiry rules.
- When only links fail, the existing capability binds the confirmed snapshot ID.
  It may fill missing links only. A deleted entry stays deleted. A stale Skip
  never starts recovery. There is no new recovery action after reload.
- With 17 of 23 links saved, the entry remains in History. Repair adds six
  missing links, or five if the upstream accepted the next write and lost its
  response. Neither path changes the renewed task's deadline.

See [recurring tasks](../specs/mvp.md#recurring-tasks) and
[Skip](0003-skipped-recurring-occurrences.md).
