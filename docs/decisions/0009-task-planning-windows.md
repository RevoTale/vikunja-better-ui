# ADR-009: Separate planning windows from deadlines and work effort

## Status

Accepted product semantics on 2026-11-02. Planning windows and completion/active
views implemented on 2026-11-03; saved named filters remain deferred.

This decision replaces the due-only planning direction in the original
[product idea](../ideas/recurring-task-client.md) and
[MVP specification](../specs/mvp.md). The implementation contract is recorded in
[planning UI](../specs/task-planning-ui-proposal.md). No existing task data is
migrated. Recurrence rules and the Jobs integration contract remain unchanged.

The separate [Today time-window presentation](../specs/today-time-windows.md)
experiment was rejected and rolled back on 2026-11-03. This planning decision
remains accepted. Completion-view filtering is implemented; custom-view
persistence has not been implemented.

## Date

2026-11-02.

## Context

The user needs to manage small one-time tasks and work completed over many
sessions in the same application. Some tasks can be completed at any point
within a week, month, year, or custom period. Today should contain work intended
to be finished by the end of today, while longer-running work remains easy to
revisit without requiring its completion every day.

Before this change, Today and the list-based Week/Month scopes filtered by `due_date`.
Long term includes tasks without a deadline or with a deadline more than seven
days away. The separate weekly ledger groups work by its due day. These views
do not express a planning window independently of a deadline.

Jobs already store a start, planned end, and completion deadline in Vikunja.
The application must remain stateless and must not invent upstream fields.

## Decision

### One meaning for each date

Use the existing Vikunja fields consistently across task contexts:

| Field | Meaning |
| --- | --- |
| `start_date` | Beginning of the planned work window |
| `end_date` | Planned completion |
| `due_date` | Hard completion deadline, when one exists |
| `done` | The task's complete result has been achieved |

The interval from start to end is the available planned window. It is not an
estimate of effort, time spent, or a record of actual work. A short continuous
session is a narrow window; a task that can be done anytime in November has a
month-wide window. The fields do not change meaning between these cases.

Day, week, month, and year choices are shortcuts for setting dates. Do not store
a separate planning unit or add `vbu:plan:*` labels. Do not infer a task type from
the number of days between its dates. Reminders remain notifications and do not
define a planning boundary. The gap between end and due is deadline buffer,
not the task's planning horizon.

### Completion views and available work

Provide two distinct ways to inspect the same unfinished tasks:

- **Finish within a period:** Today, Week, Month, Year, or a custom period show
  tasks whose planned completion falls within that period. A hard deadline in
  the period also makes a task relevant, including tasks with no planned end.
  Show each task once even when both dates match.
- **Active work:** show tasks whose planned work window includes the present.
  This view supports returning to ongoing work; it need not be empty each day.

Current-period completion views retain earlier unfinished plans visibly as a
separate backlog. Distinguish a missed planned end from an overdue hard deadline.
Do not silently move dates forward, complete tasks, or hide unfinished work when
a period ends. Missing dates do not count as dates in the past.

Completion views overlap: a task planned for today can also appear in the
current Month and Year views. These are views of one task, not copies or
mutually exclusive categories. Reaching the start date alone does not put a
month-wide task in Today. Reaching its planned completion day does.

Calendar periods use the Vikunja user's timezone and configured week start.
A period ending on November 30 includes that full local calendar day. Exact
timestamp encoding and date-only presentation require an implementation spec.

### Examples

A picnic planned for November has start November 1, end November 30, and no
mandatory deadline. On November 10 it is available in Active work and Month,
but does not need to be completed that day. If still unfinished, it belongs in
Today on November 30 and remains visible afterward as a missed plan.

Once the user chooses November 15, 14:00-16:00, replacing the broad window with
that interval makes it a plan for November 15. The task identity and meanings
of its dates stay the same. This replaces the broad plan rather than storing
both windows on one task.

A website planned for November uses the same model. Work can span any number
of sessions without completing the task after each session. Subtasks may help
but are not required by this decision.

### Jobs and effort

Preserve the existing Job calculations:

```text
end_date = start_date + duration
due_date = end_date + completion window
```

For a Job, duration sizes a concrete scheduled interval. For flexible work,
window length does not measure effort. A month-wide picnic window cannot also
encode a two-hour effort estimate in the same pair of dates. Such an estimate
can remain in the description; no structured effort field or work-session
storage is approved here.

Keep the existing required Job fields and recurrence normalization described in
[ADR-006](0006-recurring-jobs-use-native-renewal.md). A generic task with start
and end but no deadline is not automatically a Job. Narrowing a planning window
does not implicitly enable Job mode.

### Custom views

A custom tab represents a named filter, not a new task category. It may select
planned completions within a period or work windows overlapping a period, with
optional project, label, and priority constraints.

Use native Vikunja Saved Filters as the intended persistence mechanism for
these views, subject to API-version and token-access verification. The current
client has no Saved Filters integration. Do not add an application database or
silently substitute another storage mechanism if verification fails.

## Alternatives considered

- **Planning-unit labels:** rejected because the chosen design needs date-based
  views, not independently stored day/week/month/year task categories.
- **Classify by window length:** rejected because length does not express
  effort, number of sessions, or the period selected for viewing.
- **Use reminders or the end-to-due gap as the window:** rejected because
  notifications and deadline buffer have different meanings.
- **Use due dates for every plan:** rejected because a planned completion and
  a hard deadline must remain distinguishable.
- **Require subtasks for all multi-session work:** rejected because returning
  to a task does not require decomposing it first.

## Consequences

- Both small tasks and long-running work use the same upstream date fields.
- List filtering must change; renaming tabs alone cannot implement this model.
- Month-wide work enters Today on its planned last day if unfinished.
- No automatic migration of existing dates is authorized by this decision.
- Recurrence, completion, Skip, Undo, and existing Job schedule calculations
  remain governed by their current contracts.

## Implementation resolution — 2026-11-03

Date-only one-time planning windows use local 00:00:00 through 23:59:59, with
strict date and timezone validation. Presets derive dates using the user's week
start. A new window requires both boundaries. Clearing it clears both; unchanged
timed/partial legacy schedules retain their precision. A changed plan/deadline
cannot put the planned finish on a later calendar day than its hard deadline.

Today includes one-time planned ends as well as all due dates, with older work
in Needs attention and distinct Missed plan/Overdue presentation. The additive
`todayTaskCount` follows that policy; the existing `actionableTaskCount` API is
unchanged. Active work selects valid bounded windows containing now. The weekly
ledger/day queries include one-time planned finishes once within their range;
recurring projections and Jobs remain due-based.

Users can mark work they want to return to with the ordinary Vikunja label
`Revisit`. Active work recognizes that exact title across label IDs for the
optional **Revisit first** ordering. The existing ordinary-label filter uses
the selected label ID. Active membership and Today continue to depend on dates.

More links to current month, current year and a custom completion period using
the new `PERIOD` scope. A range containing today retains earlier unfinished
backlog; other ranges do not. Selection and filters live in the URL, not in
application storage. Lists refresh once per minute while visible.

## Creation form decision — 2026-11-04

For a new flexible task, choosing a finish date is sufficient to submit a
complete native window. Default its start to the earlier of today in the
user's timezone and the selected finish. An explicit start or a day selected
in the ledger takes precedence. Clearing the finish removes both boundaries.
The hard deadline is optional and separate.

## Flexible recurring availability

Flexible recurrence now accepts an independent availability date. An ordinary
repeating task created with that date stores it at local midnight in
`start_date`, leaves `end_date` empty, and uses its required `due_date` as the
last available instant. The exact internal `vbu:recurring-availability` marker
opts that task into calendar-day start normalization after native renewal.
Existing unmarked schedules retain their original semantics. See the
[creation matrix](../specs/task-planning-ui-proposal.md#create-task-contract).

## Planning form clarifications — 2026-11-05

1. **Setting a finish should be enough.** The user usually knows when to
   finish and rarely delays the start. New task accepts a concrete date
   without requiring a day/week/month preset. Selecting November 30 on
   November 5 defaults the start to November 5. A backdated finish uses its
   own day as the automatic start.
2. **Show availability in one line.** The earlier “When can you start?”
   switch made the default look like a decision required on every task.
   Show “Available from today” or the effective date. “Change start date”
   opens the calendar directly. Selecting November 12 pins that start;
   “Use automatic start” restores the derived date. Opening and cancelling
   the calendar must preserve the draft. An unscheduled task stays unscheduled
   until dates are entered. An imported finish-only task keeps its absent start.
3. **An exact finish belongs in creation too.** A person can plan to finish
   at 15:00 without scheduling a Job or setting a hard deadline. For a one-time
   plan, the optional finish time sets local `end_date`. Without a time it
   ends at 23:59:59. Neither choice sets `due_date`.
4. **Explain the mapping where the user makes the decision.** Users want to
   understand the result before creating or editing a task. Both forms show
   a preview at the bottom with a question mark beside each field. Opening it
   reads the current draft without submitting it.
5. **Make form controls discoverable.** Users could not tell how to add or edit
   labels. Organization names both actions explicitly. Task, Plan, and
   Organization each have a visible paper surface and an on-demand explanation.
   Dropdown triggers and disclosure headings suppress accidental text selection.

6. **Choose Job in Task.** On New task and full Edit, place **Schedule a timed
   session (Job)** below the description. This keeps the choice of task type
   together with the task itself. Its schedule is configured in **Plan**.

The [planning form specification](../specs/task-planning-ui-proposal.md#create-task-contract)
describes the current controls for one-time, recurring, and timed work.

## Deferred

- Verify Saved Filters operations and relative-date/null handling against the
  supported Vikunja API version and configured API-token permissions. Existing
  documentation examples alone are not an integration test.

## References

- [Vikunja dates and reminders](https://vikunja.io/help/dates-and-reminders/)
- [Vikunja Saved Filters](https://vikunja.io/help/saved-filters/)
- [Vikunja filter API](https://vikunja.io/docs/filters/)
- [Current list policy](../../internal/service/task_list.go)
- [Current Job creation](../../internal/service/task_creation.go)
- [Current weekly ledger](../specs/weekly-ledger.md)

## Main-based form rebuild — 2026-11-05

- The user clarified that “current Create/Edit” means committed main, used daily.
  They authorized a detailed specification followed immediately by implementation.
- Restore that menu's frequency placement, task property order and visible full
  editor date/time controls. Reapply agreed features incrementally on this base.
- Date-only availability was too restrictive. Add an optional start time while
  preserving the quick date-only path and automatic start.
- Optional GraphQL `startsAtTime` and `availableFromTime` write native
  `start_date`; no new durable storage is introduced. A managed repeating task
  retains its local availability clock and calendar-day gap on renewal.
- Inline planning date edits preserve existing start/end clocks. Restoring
  automatic start explicitly clears the start clock. Full Edit keeps independent
  boundaries and preserves timestamps on unrelated edits.
- This supersedes the earlier preview layout where project and priority followed
  Plan and exact editing required an additional disclosure.
- The implementation and acceptance contract is
  [the main-based rebuild specification](../specs/task-form-main-rebuild.md).

## Small controls stay visible — 2026-11-05

- User rejected the finish-time disclosure: it hides only one small field and
  adds an unnecessary action. Show the optional field directly after selecting
  the finish date. Native date semantics remain unchanged.
- General rule: avoid dropdowns/disclosures when the space saved is negligible.
  Prefer direct controls for small amounts of content. Recorded in AGENTS.md
  so future changes preserve this preference.
- Verified with `task validate`, `task test` (364 frontend tests and Go race
  tests), 12 desktop/mobile browser scenarios, and WebKit layout checks at
  320/768/1024/1440px. Safari fixture preview assets were refreshed.

## Independent reminders — 2026-11-05

- The user requested reminder creation/editing after clarifying that reminders
  do not define availability or task type. Keep reminder delivery independent
  from start/end/due semantics and Today/Active filters.
- Use Vikunja's native reminders array. Share direct date/time rows between
  Create and full Edit; preserve imported relative rules and untouched seconds.
- Existing relative rules can be removed or explicitly converted to specific
  time. New relative-rule controls are outside this small UI addition.
- Perform review → fixes → simplification → final tests as explicitly requested.
  Contract and evidence: [Task reminders](../specs/task-reminders.md).

## Explain intentions through examples — 2026-11-06

- The user clarified “go to the shop at 12:00”: it must already be done by
  12:00 and be overdue afterwards. This is a native `due_date` deadline,
  not `start_date` availability and not a Job requiring duration.
- Correct the earlier conversational claim that this example was unsupported.
  The existing deadline workflow supports it. Do not add another scheduling
  type or reinterpret start/end fields for this accepted scenario.
- Make one-time deadline date/time directly visible in Create instead of
  hiding two fields under Add a hard deadline. Explain overdue behavior in
  Create/Edit. Existing data, recurrence, APIs and completion rules stay intact.
- The user requested durable, example-led explanations to avoid repeating this
  confusion. Use intention → form choices → observable behavior → native fields.
  Include limitations explicitly, especially effort estimates inside a window
  and an exact start without duration that is not a deadline.
- Current examples: [Scheduling examples](../specs/task-scheduling-examples.md).

## Automatic availability means now — 2026-11-06

- User explicitly chose the current moment instead of midnight for automatic
  availability. Resolve it on the server during Create, to second precision;
  leaving a form open must not freeze the start at form-opening time.
- This supersedes automatic midnight for a new one-time planning window and
  the first flexible recurring occurrence. No plan still means no start.
- Explicit calendar/context dates and explicit times retain existing semantics.
  Date without time means midnight. If the automatic window already ended,
  retain its historical start instead of writing a start after its finish.
- Add optional GraphQL `startNow` (default false) to the two create inputs.
  Store only native `start_date`, no new Vikunja fields or persistence.
  Old callers, Edit, Jobs and existing tasks are unchanged. Renewal keeps the
  existing local-clock/day-gap rules, including the initial automatic clock.
- Create says Available from now and field preview explains server resolution.

## Consistent interface terminology — 2026-11-06

- User approved clearer UI names only. Do not rename user-defined labels or
  reserved `vbu:*` markers. Keep API identifiers, routes and task data unchanged.
- Use Available now, Change availability, Deadline, Timed session(s), Repeat
  timing, Fixed schedule, Extra time to finish, and Labels (section title).
- Full/inline editing of one-time tasks uses Available from and Planned finish
  rather than ambiguous Start/End. Timed sessions retain Start/End/Due because
  they describe the actual interval and its completion deadline.
- Preserve Planned finish, Missed plan and Overdue as distinct concepts.
  Update current examples and accessible control names with visible labels.
- Generated default task titles remain stored task data (including existing Job
  titles); this presentation-only change does not rename or migrate any task.

## Relative reminders first — 2026-11-07

- User wants quick relative reminders in Create/Edit: 2 hours before or 1 day
  before, with specific date/time available. This supersedes the original
  absolute-only creation scope, to reduce repeated calendar setup.
- Add reminder defaults to 2 hours before the deadline, otherwise planned
  finish, otherwise availability. Timed sessions prefer session start.
- Show the selected event explicitly; users can choose another available event.
  Never silently change an existing reminder's anchor when the plan changes.
- Without a task date, offer an absolute reminder and explain the requirement.
  Removing an anchor leaves its native rule inactive, visibly explained.
- Store native `relative_to` and signed `relative_period` seconds. Existing
  absolute instants and arbitrary relative offsets survive unrelated edits.
- Example: deadline 18:00 + 2 hours before → reminder 16:00; moving deadline
  to 19:00 moves reminder to 17:00. No task dates or Today filters change.
- Current contract: [Task reminders](../specs/task-reminders.md).

## Active work total — 2026-11-07

- User requested a total count in Active work. Show it beside the page title.
- Count all matching tasks across pagination, using the existing GraphQL
  `tasks.totalItems`; project, label and priority filters apply to the count.
- Show a placeholder while loading and an unavailable indicator on failure or
  incomplete results. Zero appears only after a successful empty response.
- No additional request, native field or persistence is needed.

## Active work in navigation — 2026-11-19

People want to know they have active tasks while working on another page.
Keep the Active work total in the desktop sidebar and mobile bottom bar
throughout authenticated navigation. Show zero when the count is confirmed.
The navigation counts every accessible project, while the page title keeps
the filtered total defined above. For example, selecting an empty project can
show 0 in the title and 3 in the menu. [Count and freshness](../specs/task-planning-ui-proposal.md#active-work-total)

## Day and week schedule — 2026-12-12

Accepted design direction. See the implementation note below.

- The user wants to see the daily routine alongside one-time errands and
  deadlines, with a way to focus on the routine alone. Keep the existing lists.
- Offer day and week views of the same schedule. Put work without a specific
  time below the hourly grid so it leaves free time visible.
- Example: a recurring workout, a one-time appointment and a one-time payment
  deadline appear together. Switching to recurring work keeps the workout
  and hides both one-time items. The switch changes only what is displayed.

See the [schedule specification](../specs/weekly-ledger.md#day-and-week-schedule)
for the approved layout and behavior.

### Completed blocks — 2026-12-12

- The user wants completed blocks to stay visible by default, dimmed and
  marked with a check. Hiding them should be easy to find, even though the
  user expects to use it rarely.
- Completing a 07:00–08:00 workout leaves a checked block in that slot.
  Hiding completed work removes the block from view. Showing it again
  restores the block without changing the workout or its next occurrence.

### Multi-day flexible work — open question, 2026-12-12

The user wants to avoid crowding the schedule with long-running tasks. Options
include omitting them or listing them below each covered day through the
deadline. Four nearest items and a way to reveal the rest were suggested.
Placement and the limit remain open, including how to handle a planned
finish earlier than the deadline.

### Keep the hourly grid and distinguish history from forecasts — 2026-12-12

- The user found the original seven-column schedule easier to read than a
  separate matrix of flexible tasks. Keep the hourly grid as the main view.
  Any extra group belongs below it, aligned with the same days.
- The user wants to see past occurrences and future computed repeats together.
  The [Week projection rules](../specs/weekly-ledger.md#projection-rules) cover
  fixed cycles. A From completion date depends on when the task is finished.
  The entries below settle conditional forecasts and missing past dates.
  A forecast cannot establish that work was completed.

### Schedule groups, conditional forecasts and color cues — 2026-12-12

Accepted for the new Schedule view. This resolves the earlier questions
about the lower groups and previewing From completion repeats.

- Keep tasks without a specific time under their day. Below them, show up
  to four flexible tasks per covered day, nearest finishes first. Reveal the
  rest for that day on demand. This keeps long lists from filling the week.
- The user wants to plan ahead even when the next date depends on completion.
  Show a distinct conditional forecast assuming on-time completion. Replace
  it with the renewed schedule when the actual completion becomes known.
  For a strict 48-hour interval, finishing Wednesday at 10:30 puts the next
  session on Friday at 10:30. The forecast anchor was settled below.
- Explain the colors where people read the grid. The user asked what each
  color means. The source of the colors and the form of the hint remain open.

See the [Schedule behavior](../specs/weekly-ledger.md#day-and-week-schedule)
and [48-hour example](../specs/task-scheduling-examples.md#повтор-через-48-годин-після-виконання).

### Schedule colors and legend — 2026-12-12

- The user approved using ordinary Vikunja label colors for categories
  across projects. When no visible label supplies a usable color, derive
  a stable color from the project ID. No new stored setting is needed.
- Show a “Colors and symbols” control beside the heading. For example,
  a green Sport label explains the green workout block. Without a colored
  label the legend identifies the project instead.
- The user approved the same alphabetical convention as Active work.
  Among visible labels with usable colors, choose the first by title,
  ignoring case. For example, green Sport wins over blue Work regardless
  of which label was attached first. See the [legend specification](../specs/weekly-ledger.md#schedule-legend).

### From completion forecast for timed sessions — 2026-12-12

- The user chose the planned session end (`end_date`) as the assumed
  completion time. Extra time to finish is a buffer before the deadline
  (`due_date`). Including it would shift the forecast later.
- A Wednesday 09:00–10:00 session with a 10:30 deadline and a strict
  48-hour repeat previews Friday at 10:00. Actual completion at 10:30
  moves the next start to Friday at 10:30. This only changes the preview.
  [Schedule rules](../specs/weekly-ledger.md#conditional-forecasts-and-color-cues)

### Flexible work through the deadline — 2026-12-12

- The user chose to keep unfinished flexible work in Schedule through the
  deadline day so that missing a planned finish does not hide the task.
- A gift planned for Wednesday and due Friday stays in the lower group
  on Thursday and Friday with Missed plan once Wednesday has passed.
  Only passing the deadline makes the unfinished task Overdue.
- This resolves the earlier question about a later deadline. It changes
  Schedule visibility only. [Group rules](../specs/weekly-ledger.md#groups-below-the-hours)

### Tasks without dates — 2026-12-12

- The user chose to keep undated tasks out of Schedule so each entry
  relates to the selected day or week. Keep unfinished undated tasks in
  Unscheduled. Do not add a separate group for them.
- A task with a Friday planned finish and no deadline still belongs in
  Schedule. Unscheduled also includes it because that list checks only
  whether a deadline exists. [Group rules](../specs/weekly-ledger.md#groups-below-the-hours)

### Recorded skips and gaps in history — 2026-12-12

- The user distinguishes pressing Skip from taking no action. Skip records
  a deliberate choice in Vikunja. An absent record cannot establish that
  choice. Drop the proposed “No data” blocks for past theoretical repeats.
- For a past workout, show a saved skip as Skipped without a check. If
  Tuesday has neither a saved occurrence nor a live task, leave it empty.
  [Schedule history](../specs/weekly-ledger.md#recurring-history) follows
  [ADR-003](0003-skipped-recurring-occurrences.md).

### Reuse existing scheduling workflows — 2026-12-12

- The user wants Schedule to draw from the existing workflows. Reuse the
  Day and Week rules, History outcomes and the same Complete and Skip
  actions so the views agree on what happened to each occurrence.
- A workout scheduled for Monday and skipped on Tuesday keeps its Monday
  slot and the same Skipped outcome as History. No second history record
  or separate recurrence rule is needed.
  [Schedule history](../specs/weekly-ledger.md#recurring-history)

### Schedule implementation — 2026-12-13

- Week remains the entry point. Schedule uses the authenticated Week query
  with an optional flag. The browser selects a day from the same seven dates.
  A block links to the existing task or the source of a forecast. Actions
  keep the existing task workflow and permissions.
- No extra history, database or writes. The [current contract](../specs/weekly-ledger.md#day-and-week-schedule)
  documents the filters, colors and forecast assumptions. The existing UI
  calls the list containing work without deadlines **Long term**.
- Repository implementation only. Local checks cover historical skips,
  calendar boundaries, prediction after renewal and the display filters.

### Compact Schedule — 2026-12-13

- The first implementation left too much empty space. The user preferred
  the original mockup and the reference calendar. Keep all seven days
  aligned, emphasize dates and use colored blocks with clear titles and times.
- Display choice for review: shorten only gaps shared by the visible columns.
  Keep the continuous scale available so free time can still be read to scale.
  A single late session must remain visible without stretching every gap.
  See [Schedule](../specs/weekly-ledger.md#day-and-week-schedule).

### Schedule home — 2026-12-14

- The user selected Schedule as the primary view across the web and installed
  app. This supersedes opening Today on launch and the Week list at /week.
  Keep the installed identity, explicit sign-in destinations and Today’s
  tasks with its unfinished backlog. The user wanted clearer navigation,
  so group secondary views in the sidebar and in More on mobile.
- Open today on phones and the current week on desktop. The user wants to
  page through days by swiping and keep the list as a secondary option.
  Swiping left from Sunday to Monday on a Monday-start profile loads a new
  week. Switching to Week list retains the selected week.
- The user wanted to read intersecting titles and see which session surrounds
  another. Use the approved inset treatment with the same shared timeline.
  Keep computed work, saved history and deadline semantics. No data changes.
- See [Schedule](../specs/weekly-ledger.md#day-and-week-schedule) and
  [installed launch](../pwa.md) for the current behavior.

### Deadline markers inside sessions — 2026-12-15

- The user showed an 08:30–12:30 job squeezed into half a phone screen by
  two deadlines. This replaces the mixed-group column fallback in Schedule
  home. Keep the job continuous and place the 09:00 and 11:00 flags inside it.
- In the approved phone preview, two flags at 10:00 share a row. Three
  at 15:00 each have a full row, their own time and an independent target.
  Three nested sessions retain three readable, progressively narrower titles.
  The fourth level or insufficient title space uses the session lane fallback.
- Week stacks pairs too, because each day has less width. This is a layout
  choice. The same rules apply to forecasts. No parent link or duration is
  inferred from a flag. See [Schedule](../specs/weekly-ledger.md#day-and-week-schedule).

## Release accessibility check — 2026-11-07

- Empty calendar buttons include their visible “Choose date” text in their
  accessible name. Inline property buttons announce both the edit action and
  displayed value; browser checks assert that full name, including the distinction
  between a one-time Deadline and a recurring task or timed session Due date.
- Scheduling choices and stored Vikunja dates remain unchanged.

### Consistent scheduling controls — 2026-12-15

The user accepted the UI review after switching views moved the controls
and identical actions appeared to do different things.

- Keep Schedule, date navigation, the view switch and project selection in
  place across Day, Week and Week list. Show mode-specific options separately.
  Use the same selected treatment in Recurring and Finish in period.
- Starting a one-time task from a [selected day](../specs/task-scheduling-examples.md#запланувати-на-вибраний-день)
  preselects that planning window. A week alone supplies no arbitrary date.
- Match the New heading and Create action to the current task type and repeat
  choice. Describe a timed session consistently while keeping the exact generated
  title visible in the storage preview. Back precedes the form. Cancel sits next
  to Create or Save changes. See [planning controls](../specs/task-planning-ui-proposal.md).
- A shift with one target names the field. Only the full editor with multiple
  dates offers Whole schedule. Existing storage and renewal rules still apply.
- Long term in More describes tasks without deadlines or due more than seven
  local days ahead. The week boundary has no bearing on this list.
- Use the same page and section headings, outline labels, day–month–year
  dates and configured clock across task views. Keep machine values in
  diagnostics and URLs. See the [weekly specification](../specs/weekly-ledger.md).

### Shifting a deadline without a time — 2026-12-15

The user confirmed that a sub-day shift starts at the last minute of the
deadline day. Starting at midnight made a later shift move the effective
deadline earlier. For 18 December plus one hour, preview 19 December at
00:59 in the profile timezone. Whole-day shifts retain a calendar date.
Applying a shift edits the draft. Saving writes the new `due_date`.
See [Shifting dates](../specs/task-planning-ui-proposal.md#shifting-dates-in-the-draft).

### Ordering the day's work — 2026-12-22

- The user reported that a four-hour session appeared after the tasks inside
  its interval. A deadline includes the extra completion time and puts work
  too late. Keep the finish-based choice of day. Within that day, order booked
  sessions by start, flexible tasks by the first relevant planned finish or
  deadline, and ordinary repeats by due time. Availability alone reserves no time.
- The user chose one 11:00 entry for buying a ticket with a 16:00 deadline.
  Show both times on one marker when both fall on the same day. Keep the
  existing Missed plan and Overdue boundaries. No additional reason was given.
- The user explicitly put unfinished water due at 09:00 above 08:30–12:30
  work at 09:10 in Today. Keep earlier unfinished days first. Within a day,
  overdue deadlines lead, then timed work and finally date-only work.
  The hour grid keeps every slot at its actual time.
- This supersedes using due time for timed session order in Today and using
  availability or a projected deadline for the corresponding Week list time.
  The list orders results before pagination. No stored dates, recurrence
  rules or completion actions change.
- Review found two existing forecast differences. Apply the same local-day
  rule through daylight saving changes and the [session start rule](0006-recurring-jobs-use-native-renewal.md)
  to monthly previews in both views. The list excludes conditional forecasts
  as before. When plan and deadline coincide, display one deadline.
- See the [examples](../specs/task-scheduling-examples.md#робота-вода-і-квиток-в-один-день),
  [list and grid rules](../specs/weekly-ledger.md#active-and-computed-work)
  and [loading decision](0005-fresh-task-loading.md#today-rows--2026-12-22).

### Unfinished tasks in Flexible work — 2026-12-24

- The user clarified that Flexible work should show only tasks still to do.
  This narrows the default visibility of completed work in Day and Week.
  Keep timed markers under the existing Hide completed control.
- Completing a Monday–Friday errand removes it from all five columns of
  [Flexible work](../specs/weekly-ledger.md#groups-below-the-hours), even
  with Hide completed off. Undo restores it. Use the existing Vikunja
  `done` flag exposed as `isDone`.
