# Weekly ledger

## Purpose

The Week list in [Schedule](#day-and-week-schedule) answers two questions.

1. What active work is planned to finish or due on each day?
2. Which scheduled recurring occurrences are computed later in the week?

It uses day rows instead of seven narrow columns so task titles, metadata, and
completion controls remain readable on phone, tablet, and desktop.

## Navigation and boundaries

- The authenticated landing page is Schedule. Week list opens the current
  Vikunja week unless a date is already selected.
- Previous and Next move by seven calendar days. Today returns to the current
  week and scrolls to today's row.
- A selected week is stored as an absolute `YYYY-MM-DD` date in the `week` URL
  query parameter. The backend normalizes it with the Vikunja user's timezone
  and configured week start.
- Selected dates are limited to ten years before or after today to keep
  recurrence expansion bounded.
- Project filtering remains URL-backed.
- One-time tasks appear once under the earliest planned finish or hard deadline
  within the selected range. A start date alone does not select a task. Jobs and
  recurring tasks remain due-based. Dates outside the range are not shown; the
  weekly ledger does not add the completion-period view's older backlog.
- All seven days remain visible. Every day ends with a low-emphasis `Add task`
  row, including empty days.
- The current week remains chronological from its configured start. Past dates
  precede the Today boundary, followed by future dates under Upcoming. There is
  no Earlier this week heading. Empty upcoming groups are omitted.
- Past and future weeks remain chronological from the configured week start,
  normally Monday, through all seven days.
- The Today navigation control returns from another week to the current week and
  scrolls to today's first row. In the current week it scrolls directly to that
  row. Opening or returning to the current week does not auto-scroll. Only an
  explicit Today action scrolls after the requested week's rows load; background
  refreshes never take over the user's scroll position.

## Active and computed work

An active task is a real Vikunja task. It retains the normal task link,
completion behavior, metadata order, and recurrence explanation.

A computed occurrence is a read-only projection derived from a real recurring
task. It:

- uses a dashed card with secondary colors and the explicit badge `Computed`;
- links to the source recurring task;
- has no Complete, Skip, Delete, or Undo action;
- is never persisted or sent to Vikunja as a task; and
- is recalculated from fresh Vikunja data on every Week query.

Today and Finish in period keep earlier unfinished work above the selected
range. Within that backlog use descending priority, then the earliest finish.
Keep local days chronological in period and Week lists. For each day use the
[calendar order](../decisions/0009-task-planning-windows.md#ordering-the-days-work--2026-12-22).

1. Open tasks past a hard deadline come first by descending priority, then
   earliest deadline. A missed plan alone stays in its timed or date-only group.
2. Merge live and computed work by time. Use session start, then end and
   deadline for tied starts. For one-time work use the earlier relevant
   planned finish or deadline on that day. Ordinary repeats use their due
   time. Availability and imported repeat end dates never book time.
3. Date-only work follows as `Anytime`. Within each source use descending
   priority, then title and ID for ties. At equal times real tasks precede
   projections. Sort real work before paging.

## Projection rules

Scheduled-cycle day, week, and monthly recurrences are expanded after the live
occurrence into the selected week. An overdue live occurrence remains visible
exactly once under its original due-date day. Only computed due instants at or
after the current instant are shown: missed theoretical occurrences are not
backfilled, while the next interval-aligned occurrences remain visible.
The grid and list advance date-only daily or weekly repeats by local calendar
days, including at daylight saving transitions. Scheduled monthly sessions
advance from their start and retain their duration and extra time. A session
crossing midnight occupies its actual grid interval and belongs to the
completion list on its due date. When a one-time plan and deadline are the
same instant, show just the deadline in the list and grid.

Completing the overdue task then refreshes the Week view from Vikunja's
resulting live due date.

In Week list, From-completion recurrence is never projected because its next
date depends on the actual completion time. An overdue From-completion task
therefore remains under its due-date day with no computed occurrence. Its active
card explains when the task repeats.

- `Next due: N days after completion` for date-only recurrence.
- `Next due: N calendar days after completion at HH:MM` with Keep due time.
- `Next due: exactly N hours after completion` for strict elapsed recurrence.

Timed sessions use **Next start**. For a 09:00–10:00 session due at 10:30,
Keep start time of day preserves 09:00. Schedule, Week list and Recurring
use the same start time in the hint. The [session rules](recurring-jobs.md#schedule-model)
define the next start after completion.

## Data contract

The additive GraphQL `week(input: WeekInput!): WeekView!` query returns:

- inclusive `startsOn` and `endsOn` local dates;
- exactly seven day groups containing active tasks and computed projections;
- completeness and safe upstream issue information.

The Go backend performs recurrence expansion. The browser never calls Vikunja
or calculates authoritative recurrence dates. Projection does not add a
per-task Vikunja request.

The app remains stateless and does not cache Week results. Every query uses
fresh Vikunja task pages. To limit upstream work and Go memory:

- current and past weeks request only tasks due inside that week;
- a future week requests tasks due inside that week plus recurring source tasks
  before its end, using Vikunja filters before pagination; and
- remaining pages may load concurrently, but the backend does not duplicate
  their task arrays before grouping the result.

The daily `day` query shares the same engine, scoped to one local date. Future
days include earlier recurrence sources even inside the current week. Project
and ordinary-label filters are applied upstream. Both calendar views stop at
10,000 computed occurrences and report an incomplete/too-large result, never a
silently truncated schedule. This bounds unusually short recurrence intervals.
When just a recurrence forecast fails, Day, Week list and the grid show a
warning and keep valid entries. An incomplete upstream read or a size limit
still prevents presenting partial rows.

## Accessibility and responsive behavior

- The Week view is ordinary document structure: sections, headings, lists,
  links, and buttons. It is not an ARIA spreadsheet grid.
- The seven day sections share one bordered weekly-table treatment. Current-week
  group headings remain visible as divider rows while preserving chronological
  past days, Today, and Upcoming ordering.
- Desktop day rows use a fixed date column separated from the flexible task
  column. Narrow screens stack the date heading above full-width task cards and
  require no horizontal page scrolling.
- `Add task` is the final row in each day's task column. It opens the existing
  creation flow with that local date and the selected project prefilled. The
  creation type can change without losing this context.
- The add row remains visibly labelled and keyboard accessible. Its touch target
  is at least 44 CSS pixels high on narrow screens; it does not depend on hover.
- A Today divider marks the current day without changing the
  background of the full day row. The date also uses
  `aria-current="date"`; Computed remains visible text in addition to its border
  treatment, and overdue real tasks retain their explicit overdue schedule text.
- The current week lists past days in order, followed by the Today and
  Upcoming headings with their day headings one level below.
- Week navigation and every task action remain keyboard accessible.

## Day and week schedule

[ADR-009](../decisions/0009-task-planning-windows.md#day-and-week-schedule--2026-12-12)
records the design. **Schedule** is the authenticated home at `/week`.
Below 768 px it opens today's Day view in the profile timezone. Wider
screens open Week. Explicit `view=day`, `view=schedule` and `view=list`
select Day, Week and Week list with the same local `week` date and project.
The Schedule heading, date, arrows, Today, view selector and project stay in
the same place in all three views. Day and Week show the filters,
Full hours and Colors and symbols. Week list shows its own legend.
Switching views retains the selected date and project. In Day, swipe left for the
next date and right for the previous one, including across week boundaries.
Vertical scrolling, date buttons, arrows and Today remain available.
Within the same schedule week reuse the loaded query and retain the
minute refresh. Fetch the next week on crossing its boundary.

**New task** uses an explicitly selected Day (`view=day&week=YYYY-MM-DD`)
as a one-day plan. For example, selecting 16 December prefills both
Available from and Planned finish with 16 December. Deadline stays empty.
The default Day without a selected date and the two whole-week views leave
the plan empty. Each **Add task** row in Week list still uses its own date.

**Recurring only** and **Hide completed** use `recurringOnly=true` and
`hideCompleted=true` in the URL. Disabled filters are omitted. The grid
applies these filters locally without an extra Week request. Week list
retains the two choices in the URL for the return to the grid and keeps
its existing rules for active tasks and projections. Opening a task and
choosing Back, reloading or following a [shared link](share-links.md)
restores the filters. Full hours is temporary.

Sessions overlapping in time can use inset blocks. A fully contained block
leaves both edges of the longer block visible. A partial overlap continues
to its own end. For simultaneous or close starts, a thin lead-in marks
the start while titles are staggered. Show up to three layers. Use separate
session columns where more layers or short sessions leave too little title space.

A deadline during a session (start inclusive, end exclusive) sits inside it
without taking a session column. In Day two flags at one minute sit side by
side. Three or more use separate rows. Week stacks flags even for pairs.
Each grouped flag shows its own due time and opens its own details. Reserve
room for titles and dense rows on the shared axis in both hour modes. Extra
pixels change neither stored times nor relationships. The same rules apply
to live tasks, history and projections.

While loading, reserve the title, date strip and time grid. Use the profile
timezone for today and keep a loaded schedule visible during refresh.
A project directory error is separate from week data. Retry repeats
the failed read in place and keeps the current view and filters.
[Loading policy](../decisions/0005-fresh-task-loading.md#implemented-loading-treatments)

Open a block for the full title, time,
status and link to the task or source series. Completion and skipping stay
on the existing task screen.

Both modes use `week(input: {schedule: true})` with the profile timezone
and week start. Omitting the flag or passing null or false keeps the list
rules above. Schedule fetches dated records and overlapping windows including
completed records. Current and future periods include earlier open sources
for recurrence. The existing candidate limit applies before grouping. At
most 10,000 task and projection placements are returned. An incomplete week
shows an issue instead of a misleading empty grid. When a local recurrence
time is impossible or ambiguous, `PROJECTION_UNAVAILABLE` preserves saved
tasks and valid previews alongside a warning. Changing day within the
week never requires an additional request per task.

- Compact layout trims unused edges and shortens shared gaps. Each visible
  column uses the same scale. Session duration and deadline timestamps stay
  unchanged. **Full hours** restores the continuous scale from midnight to
  midnight. This display preference lasts while Schedule stays open.
- Day shows one date. Week aligns seven days on a common time axis. Keep any
  additional task groups below the grid in the same day columns. Selecting a
  day opens its schedule. Both views support all work and recurring work only.
- A timed session (`vbu:job`) occupies a colored block from `start_date` to
  `end_date`. A 07:00–08:00 workout leaves 08:00 free even if its completion
  deadline is 08:30. Show a standalone 12:00 deadline (`due_date`) as a marker
  without assigning any duration.
- Show a precise one-time planned finish as ◇ at its local time. When a
  later deadline falls on the same day, show it on that marker, for example
  **11:00 · Due 16:00**. An earlier or equal timed deadline takes precedence.
  Local 23:59:59 means a whole-day plan. An explicit 23:59 remains timed.
  Keep a later day's deadline on its own date and the existing multi-day
  summary below. Passing a deadline changes its status in place.
- Group dated tasks without a specific time below their day. A flexible
  availability window does not reserve the entire interval.
- Reuse the distinction between live tasks and computed occurrences above.
  Neither changing the view nor filtering the schedule writes to Vikunja.
- Show recorded history and future fixed-cycle projections in the same grid.
  A computed interval is read-only. Preserve the current From completion hint
  on the live task. For example, a session starting exactly 48 hours after
  completion has no confirmed next start until the current one is completed.

### Completed blocks

- In both Day and Week, keep completed blocks in their scheduled slots by
  default. Dim the color and show a check with an accessible completion label.
- Keep a show/hide control visible alongside the schedule controls. Hiding
  completed work preserves the selected period and recurring-only filter.
- The Week list excludes completed tasks. Schedule includes
  completed one-time tasks and [recurring history snapshots](../decisions/0001-recurring-history-snapshots.md)
  for the displayed period, using the saved session interval.

### Recurring history

- Reuse the existing Go services for Day and Week projections, task
  classification, completion and skipping. Read the same Vikunja records
  as History. The Schedule forecast must never advance a live series.
- History pages sort by `done_at`. For a timed occurrence, select and
  place its block by the saved `start_date` and `end_date`. If a Sunday
  session is skipped on Monday, the previous week's grid must still show
  Sunday's skip even though the action happened in a different week.
- Show a [recorded skip](../decisions/0003-skipped-recurring-occurrences.md)
  as Skipped without a completion check. Use the existing `completionOutcome`
  because both completed and skipped snapshots have `done=true`.
- Leave gaps empty. Never extrapolate past blocks from a recurrence rule,
  assign a skip automatically or add a “No data” placeholder. An incomplete
  response still needs the usual warning.
- An unfinished live occurrence is separate from history. The existing Week
  list shows an overdue occurrence once on its original due day.

### Groups below the hours

- Exclude tasks with no `start_date`, `end_date` or `due_date` from Day
  and Week in Schedule. Do not exclude all of Long term. An unfinished
  task with a planned finish and no deadline can appear in both views.
- Keep tasks tied to one day without a specific time in the first group.
- **Flexible work** shows only unfinished tasks (`isDone: false`) under each
  covered day, including the last. A Monday–Friday errand appears in five
  columns. Completing it removes it from all five and their counts regardless
  of **Hide completed**. Timed markers still follow the [completed block
  rules](#completed-blocks).
  Show the four nearest finishes per day and a control with the remaining
  count. Expanding Wednesday leaves the other columns unchanged. Day uses
  the same rule for its selected date.
- When a flexible task has a deadline later than its planned finish, keep
  the unfinished task in this group through the local deadline day inclusive.
  Show Missed plan once the planned finish passes, then Overdue only once
  the deadline passes. A future column alone cannot trigger either status.
  Keep the original dates and Active work membership rules unchanged.
  See the [gift example](task-scheduling-examples.md#подарунок-до-пятниці).
- A timed deadline stays visible on the grid even if the flexible task falls
  outside the first four. Neither group reserves hours.

### Conditional forecasts and color cues

- Keep the existing Week list's [projection rules](#projection-rules).
  Schedule additionally previews From completion repeats assuming on-time
  completion. Show a distinct symbol and text explaining that assumption,
  separate from fixed-cycle Computed blocks and recorded history.
- For a timed session, use its planned end (`end_date`) as the assumed
  completion instant. Exclude the extra time before `due_date`. Apply the
  configured recurrence rule, including Keep start time of day when enabled.
- For other From completion tasks use the current due instant as the
  assumption. Date-only repeats keep the local calendar day boundary.
- Conditional previews are read-only. They create no Vikunja tasks, reminders
  or history. Recalculate from the confirmed renewed task after completion,
  respecting the [session timing rules](recurring-jobs.md#schedule-model).
  See the [48-hour example](task-scheduling-examples.md#повтор-через-48-годин-після-виконання).

### Schedule legend

- In Day and Week, place “Colors and symbols” beside the heading. Open it
  by click, tap or keyboard. Pair each displayed swatch with its label or
  project name. Explain the symbols for completion, fixed-cycle projections,
  conditional forecasts and deadlines. Keep those states legible without color.
- Use the ordinary label's Vikunja `hex_color`. Ignore internal markers.
  If no ordinary label has a usable color, derive one from `project_id`.
  Keep it consistent across days, filters and views. The sample categories
  in the mockup are illustrative. No task or project data is written.
- The authenticated GraphQL field `Label.hexColor` maps Vikunja
  `hex_color`. It is null for internal markers or absent colors.
  The browser accepts six hexadecimal digits with an optional leading #.
- Among ordinary labels with usable colors, choose the alphabetically first
  nonempty title after trimming whitespace and ignoring case, following
  [Active work ordering](task-planning-ui-proposal.md#ordering-active-work).
  For identical normalized titles, use the lowest label ID for stable results.
