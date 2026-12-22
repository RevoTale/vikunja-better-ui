# ADR-005: Keep task loading fresh and overlap independent reads

## Status

Accepted

## Date

2026-08-21

## Context

Production task lists can spend hundreds of milliseconds waiting for Vikunja.
The Go service itself is fast, but the list workflow needs user settings,
projects, sometimes labels, and one or more task pages. Serializing independent
reads adds their network latency. A normal TTL cache would improve repeat
latency but could temporarily hide a completion, a new occurrence, or an
external Vikunja edit.

The UI should remain responsive without claiming stale data is fresh, and the
backend should remain stateless and simple.

## Decision

- Do not cache task or metadata results across completed requests in Go.
- Start independent user, project, and label reads concurrently.
- Start unfiltered task loading once its actual prerequisites are ready instead
  of waiting for projects used only to map the response.
- Read active-task page 1 first, then load the remaining known pages with a
  concurrency limit of four. Assemble and validate them in page order and never
  return a partial successful list.
- Coalesce identical user, project, and label reads only while the upstream call
  is in flight. One canceled caller does not interrupt remaining waiters, while
  the final departing caller cancels the upstream request. A later caller
  always performs a fresh read.
- Let Apollo display normalized cached rows immediately, but require a network
  refresh for task-list views. Show refreshing and failed-refresh states.
- Measure upstream calls by coarse resource and duration without logging URLs,
  query parameters, IDs, content, or credentials.

## Loading presentation policy

Added 2026-09-28. This is the preferred direction for future UI changes, not
confirmation that every existing loading state implements it.

- Prioritize initial page loading and independently loaded components. Render
  the static shell immediately and reserve space for delayed content such as
  timezone, avatars, and counts.
- Prefer layout-matched skeletons for predictable content regions over briefly
  flashing “Loading…” text. Keep related fields together; let independent
  sections load and fail without hiding already available content.
- Never show “No tasks”, a zero count, or a fabricated default while the value
  is unknown. Show an empty state only after a successful empty response.
- Avoid repeated placeholder/content replacement and artificial minimum waits.
  Respect reduced-motion preferences. Loading and error feedback must remain
  accessible without moving surrounding controls.
- Preserve mandatory fresh reads. A placeholder, transition, or cache must not
  delay fetching or make previously fetched data look verified as current.
  Retained data is only a temporary display during revalidation, not a freshness
  guarantee; a failed read must remain explicit.
- Ask the user when choosing a loading treatment involves an unresolved UX
  tradeoff. Do not introduce another timing or indicator convention silently.

### Implemented loading treatments

- Added 2026-12-15. The user wanted [Schedule](../specs/weekly-ledger.md#day-and-week-schedule)
  to stay still while loading. Reserve the date line, seven dates and the
  Day or Week grid. Keep the controls mounted. Wait for the profile timezone
  before indicating today. Only show empty results after a successful read.
  Preserve the refresh feedback and report project errors independently.
  Check the top of the hour grid before and after a delayed Week response.

- Added 2026-12-04. The static document reserves shell geometry while React and
  the first route are loading. The header and desktop sidebar edges align with
  the application shell. Back links from task creation and details use client
  routing, retain the destination's search parameters and keep the shell
  mounted while the fresh task read runs.
- Added 2026-12-04. Creation and full editing show the same form-shaped loading
  treatment. Each route keeps its heading and exit control visible while its
  initial read runs. Validation reserves a line below the field and reports a
  summary without moving the form. Failed saves leave the draft mounted, and a
  confirmed edit stays pending until navigation completes.
- History keeps the last completed page visible on a page change within the
  same project. The pending status names the requested and displayed pages,
  and links from retained rows return to the displayed page. A project change
  uses the list skeleton while its first result is unavailable.
  [Reserve layout space](https://web.dev/articles/optimize-cls) and
  [announce status without changing focus](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22).
- Reserve the timezone line before the session arrives. Show an inline skeleton
  while pending and “Timezone unavailable” when no value can be loaded.
- Use content-shaped placeholders for the initial task list, task details,
  discussion context, comments, and lazy editor. No artificial wait is added.
- Task-list placeholders use the same card padding, schedule column, and action
  size as loaded rows, with three badge placeholders per row. A shared grid
  reserves a 2.75rem title/schedule row and a 3.125rem metadata row on phones (1.5rem
  at `sm` and above). Short active, overdue, and completed tasks therefore have
  exactly the same row dimensions as their skeletons, even without a completion
  button or comment count. These are minimums, not fixed heights. Titles and badges
  may wrap to two lines or grow further for longer content; never clip text to
  force an exact skeleton height. Responsive regression tests require equal row
  width, position, and height for short content and the controlled two-line fixture.
  Active work tests cover the ungrouped list. [Today rows](#today-rows--2026-12-22)
  cover delayed profile, initial read and background refresh.
  Badge list items use flex layout so inline baseline space cannot enlarge the
  metadata rows differently across platform fonts. Tests also vary the inherited
  line box without relaxing exact skeleton-to-content geometry checks.
- Place the comment count at the left of the metadata row, with flexible space
  before the right-aligned badges. On phones this row spans the full card content
  width, rather than leaving the schedule column empty and squeezing badges into
  unnecessary rows. At `sm` and above it aligns with the task title. Skeletons
  use the same responsive grid. The badge group wraps beside the count; longer
  content remains unrestricted. Keep the count separate from the semantic list
  of task labels. Test both compact and wider project names so font-dependent
  wrapping does not hide an overly constrained mobile layout.
- Comment counts arrive with the existing `cache-and-network` task queries,
  not through per-task requests. Retain known counts during revalidation, with
  `aria-busy` and an updating accessible label/tooltip. Only unknown counts use
  inline skeletons. Initial placeholders and loaded links share a 4rem by 1.5rem
  slot, with room for `999+` across fallback fonts and increased character spacing.
  Zero/unavailable counts reserve that space without a link, so badges do not move.
  Null counts after loading are unavailable, not permanently loading.
- The Today badge also uses `cache-and-network`, retaining the last known value
  while fetching. Its skeleton, number, and unavailable marker share a 2rem by
  1.25rem slot. Both count displays use tabular digits and show `999+` above 999;
  accessible labels and tooltips retain the exact count. These are bounded
  display slots, not truncated API values. Cached counts are never a substitute
  for the network read or an error state.
- Keep the discussion composer mounted during comment reads. Retain the last
  successful comment page while sorting, paging, or refreshing. Show “Updating
  comments…” in reserved space and expose `aria-busy` on the comments region.
  The page label describes the displayed response, not the pending page.
  If loading fails, explicitly identify retained comments as the previous
  successful result. Refresh remains available for retry.
- Use placeholders for quoted authors, original-comment reads, and attachment
  loading. Never substitute a different comment's content as a loading fallback.
- Respect reduced motion: placeholder pulsing and status opacity transitions
  apply only when motion is permitted.

The existing one-second delay for the manual refresh spinner and task-list
toast remains. Discussion freshness is indicated immediately without replacing
the comments or editor. No TTL cache, extra per-task request, artificial minimum
loading duration, or delayed network request is introduced.

Skeletons approximate unknown content; they cannot guarantee identical height
for arbitrary comment bodies. This does not promise zero layout movement when
the actual data changes.

Implementation uses Apollo's existing query results and `previousData`, not a
second application cache. See [Apollo query results](https://www.apollographql.com/docs/react/data/queries)
and [React Suspense fallbacks](https://react.dev/reference/react/Suspense).

### Today navigation count

The Today navigation count uses the independent authenticated
`actionableTaskCount` GraphQL query. One Vikunja task-list request with
`per_page=1` and `filter_include_nulls=false` applies
`done = false && (due_date < <now> || start_date <= <now>)`, using an absolute UTC
instant. The count comes from validated pagination metadata, not a page length.
No user, project, label, comment-count or per-task reads are needed. Filtering
and counting remain upstream; the app does not scan or retain all matching tasks.
The existing [Vikunja filter contract](https://vikunja.io/docs/filters/) excludes
unset date fields. Real-fixture regressions exercise each side of the union.

Desktop and mobile share one query observer in the shell. Its reads overlap
page loading, use no backend TTL cache, and never gate a task mutation's success.
Task-changing mutations trigger a background refresh on success and uncertain
failure; comment and label creation alone do not. Count reads are serialized:
invalidation during a pending read queues one trailing read, and the badge remains
marked as updating until that read finishes. A preceding response may be displayed
as the last known value, never as a confirmed current count.
Hidden tabs skip the one-minute poll. Focus and navigation
refresh the count; failed reads render an unavailable marker instead of a stale
number. This is periodic freshness, not a real-time subscription.

### Verification expected when implementing

Use controlled response timing in browser E2E tests on mobile and desktop:

- Measure layout positions before, during, and after delayed content arrives.
- Observe loader visibility and transitions, including fast and slow responses.
- Assert that unresolved data never passes through misleading empty states.
- Delay independent sections separately and verify that available content stays
  usable. Cover failures and retries as well as success.
- Verify that a fresh request still occurs; retained content must not suppress it.

DOM visibility and geometry checks detect specific regressions, not every
perceptual flash. Supplement them with browser recordings or visual inspection.

## Alternatives considered

### Backend TTL or stale-while-revalidate cache

This lowers repeat latency but creates a period where completed or externally
edited tasks appear current. Rejected because freshness is part of the product
workflow and cache invalidation would add state and mutation coupling.

### Fully serial Vikunja requests

This is straightforward but makes independent network delays cumulative.
Rejected because bounded concurrency is small, testable, and materially shortens
the critical path.

### Start every request immediately

Some views need the user timezone, label IDs, or project validation to construct
the correct task query. Rejected because speculative calls would be incorrect or
wasteful.

## Consequences

- A typical Today list uses one user, one projects, and one tasks request; Jobs
  adds labels. Those calls overlap where their dependencies allow.
- Lists larger than one Vikunja page use more calls, but at most four remaining
  pages are active concurrently.
- Repeated navigation still reaches Vikunja, so freshness does not depend on a
  TTL. Apollo improves perceived speed while visibly refreshing.
- Slow upstream resources are identifiable from logs without exposing user data
  or secrets.

## Upstream-call audit — 2026-11-07

- User requested a full call-path review and fewer Vikunja requests without
  changing business rules. Measure call counts before changing the workflow.
- Share a label catalogue only during the pre-creation marker-resolution phase.
  Three existing markers need one Labels read instead of three. A missing
  marker still requires creation and a fresh catalogue read before selecting
  its canonical lowest ID. Every new operation starts fresh.
- Hierarchy validation reuses the parent relations already read in the same
  pre-write phase. Keep child/ancestor checks, bounds and uncertain-write
  readback. This does not introduce an atomic hierarchy guarantee.
- Do not globally coalesce task reads across writes: a confirmation must not
  join an earlier read and incorrectly confirm stale state. Keep permissions,
  task versions, post-write confirmation and recurring reconciliation intact.
- Audit inventory and measured checks: [Upstream API audit](../specs/upstream-api-audit.md).

## Read recovery and empty results — 2026-12-15

The user requested consistent recovery from the same temporary read failure.
Offer **Retry** as the primary action for a failed read. Keep Reload page as
a fallback where available. Retrying never submits a mutation. Distinguish
an empty list from a successful read narrowed to zero by active filters.
For example, History explains what will appear before the first completion.

### Today rows — 2026-12-22

- The user reported flashing headings during loading and asked for a clearer
  overdue indication. The previous Needs attention and Finish today headings
  arrived with the response and moved the rows beneath them.
- Keep the day controls in place. For a dated link, reserve the heading,
  filters and list until the profile identifies the local date. Preserve
  the fresh read and the existing refresh, retry and empty-state rules.
- Implementation choice for Today and Finish in period. Keep named regions
  and use a divider in the normal gap. Use a narrow accent and visible
  Overdue text. Retain the date, time or interval, completion deadline
  and a single priority badge. A missed plan has its own status.
- Check that the first short row matches its placeholder on desktop and
  mobile. During refresh keep the existing list until the new result arrives.
  On adjacent days keep the date in the page heading and the count after
  the list, so loading a day never adds a second heading above the first row.
  Removing the last earlier task must leave the next first row at the same
  vertical position. See [calendar order](0009-task-planning-windows.md#ordering-the-days-work--2026-12-22).

### Long relationship lists — 2026-12-22

- The user reported recurring tasks with around 100 subtasks or related tasks.
  They proposed a button showing how many more links are available and a
  dialog, so the list no longer pushes later sections far down the page.
- Implementation choice for each long group on any task. Preview five links,
  filling open work first, and keep all entries in the dialog. For 61 links,
  **Show 56 more** opens 61. Keep the existing full progress counts and
  the warning for multiple parents. No changes to stored links or recurrence.
- The existing independent read supplies title, ID and completion state.
  Filter locally and preserve distinct IDs even for identical titles. Reuse
  the confirmed mutation result with a warning if the follow-up read fails.
  Retry only the read. Review found that pinning a separate mutation result
  could hide newly added links. Update the existing Apollo query so later
  reads take precedence. See the [task page specification](../specs/inline-task-editing.md#long-relationship-lists).
