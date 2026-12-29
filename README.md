# Vikunja Better UI

A focused Vikunja client for the workflows I actually use.

The main problem this solves is recurring tasks. Completing one should renew it
predictably without making me repeat Vikunja's full setup flow. The app also
keeps Today, Jobs, tasks without deadlines, and recent history close at hand.
It is deliberately not another general project-management system.

Browse the [documentation and decision index](docs/README.md) or the
[architecture and access map](docs/architecture.md).

## AI-made only

This repository is made only through AI agents.

I define the product direction, constraints, and accepted decisions. AI agents
write the code, tests, and documentation. This is intentional and applies to
the whole repository.

## What it does

- Shows work to finish today, including earlier unfinished plans and deadlines.
- Keeps flexible work accessible throughout its planning window in Active work.
- Presents Week as a responsive day-row ledger with read-only scheduled-cycle
  projections and honest completion-based recurrence explanations.
- Keeps jobs in both Today and their own view.
- Groups tasks without deadlines by collapsible project.
- Creates one-time and recurring tasks, with an optional Job schedule for
  either type.
- Defaults recurring tasks to renew from completion, while also supporting a
  scheduled cycle.
- Completes recurring tasks in one click and keeps a Vikunja-backed history
  snapshot.
- Gives one-time tasks and one-time Jobs a short Undo window.
- Shows the latest 30 completed tasks initially, with URL-backed paging.
- Exposes a read-only Extended page for useful raw Vikunja fields.
- Works across phone, tablet, and desktop and follows the system light or dark
  color scheme with the configured TweakCN theme.

Vikunja **2.8.0 is the minimum supported version**; the app uses REST API v2.
Upgrade Vikunja before upgrading Better UI. Deleting a task moves it to Vikunja's
30-day trash; restore it in Vikunja. Better UI has no deletion Undo. Reminders
follow native task subscriptions and notification settings. Compatibility scope
and checks: [ADR-012](docs/decisions/0012-vikunja-2.8-compatibility.md).
Startup checks `/api/v2/info` and rejects older, unknown or prerelease versions.
If this check cannot reach Vikunja, startup fails rather than serving an unsupported integration.
The isolated E2E suite uses signed 2.8.0 binaries on Linux amd64 and arm64.
Older versions are not part of the current compatibility guarantee. Upgrade
Vikunja separately, following its [upgrade guidance](https://vikunja.io/docs/upgrade/)
and taking a backup first; updating Better UI does not upgrade your instance.
Better UI honors the instance's `service.maxitemsperpage` limit and reads
additional pages when needed, rather than requiring a particular server page size.

### Overdue schedule display

Overdue rows keep the date, time or session interval visible. A red accent
and **Overdue** text flag a missed deadline. Priority appears once alongside
the other badges, including **No priority** when unset on an overdue task.
Date-only entries hide the stored end-of-day time.

Today keeps earlier unfinished work at the top. Within a day, overdue
deadlines come first by priority and then due time. Timed sessions follow
by start alongside other tasks by planned finish or deadline. Date-only
work comes last. In Schedule, an 11:00 plan with a 16:00 deadline has one
marker showing both times. See [calendar rules](docs/specs/weekly-ledger.md#active-and-computed-work)
and [examples](docs/specs/task-scheduling-examples.md#робота-вода-і-квиток-в-один-день).

## Recurring renewal behavior

Timed recurring tasks that renew **From completion date** default
**Keep due time** to enabled. The completion date controls the next calendar
date, while the task keeps its configured local deadline.

For a task due at 20:00 every two days:

| Renewal configuration | Completed | Next due |
| --- | --- | --- |
| From completion date; Keep due time on | Sunday 10:00 | Tuesday 20:00 |
| From completion date; Keep due time on | Sunday 21:00 | Tuesday 20:00 |
| From completion date; Keep due time off | Sunday 21:00 | Tuesday 21:00 |
| Fixed schedule; current due Monday 20:00 | Tuesday 10:00 | Wednesday 20:00 |

Turning **Keep due time** off retains strict elapsed recurrence: two days means
exactly 48 hours. Fixed schedule remains anchored to the existing schedule.
Complete and Skip use the same calculation. Date-only tasks do not show this
option.

See the [Keep due time specification](docs/specs/keep-due-time.md) for marker,
timezone, daylight-saving, validation, repair, and History behavior.

### Recurring Jobs

Enable **Job** on either creation form to add a start time, duration, and
completion window. A recurring Job keeps one live Vikunja task ID, uses the
same Completion and Skip behavior as every recurring task, and writes a
non-recurring Job snapshot to History for each occurrence.

History snapshots copy task fields, permitted labels and **Related** links only.
Comments and subtasks are never copied. Native renewal keeps the same live task
ID, so its existing discussion and subtask relationships remain on that live
series. Complete and Skip save the outcome in History before copying links,
including links to earlier History entries. If only links are missing, use
**Repair** to add them to the same entry. If the response was lost, check the
next due date and History before taking another action.

The next Job interval is always coherent:

```text
endAt = startAt + duration
dueAt = endAt + completion window
```

- **Fixed schedule** advances from the previous `startAt`, skipping elapsed
  intervals when overdue.
- **From completion** normally starts after the exact elapsed interval.
- **Keep start time of day** instead advances the completion date by calendar
  days or weeks and restores the selected local start time, including across
  daylight-saving changes.

Live recurring Jobs display separate **Timed session** and **Recurring** badges.
**Next start** follows the session start. **Next due** describes an ordinary repeat. They do
not offer Undo. See the [Recurring Jobs specification](docs/specs/recurring-jobs.md)
and [ADR-006](docs/decisions/0006-recurring-jobs-use-native-renewal.md) for the
full creation, renewal, repair, projection, and History contracts.

### Task creation defaults

New task starts from the project, ordinary label and priority selected in the
originating view. A selected calendar day initializes a one-day plan for a
one-time task, the first due date for recurrence or the start date for a Job.
Schedule → Day carries an explicitly selected date. Week alone supplies no date.
Suggestions never fill fields automatically. Choose **Schedule a timed session**
to switch modes. The heading and Create button follow the selection. The global
New action stays hidden during creation to protect the current draft.

Use the history icon beside title, project, priority, labels, dates, times, or Job
duration and completion window to reuse that field from the latest task. Labels
are added without removing current selections. Date/time buttons copy exact
calendar dates or minute-precision local times in the Vikunja user's timezone,
including past dates; they never shift to today. Reusing time leaves the selected
day unchanged, and reusing a day leaves the entered time unchanged. A due date
is required before applying a one-time due time. Missing schedules and date-only
deadline times have disabled buttons. Descriptions and recurrence rules are
never copied. A click can replace the selected field;
loading a suggestion cannot. Unavailable values have disabled buttons.

Creation context is applied once, before editing begins. Refreshing projects,
labels or suggestions cannot reapply those defaults or restore a label you
deselected. Inaccessible projects fall back to normal project selection;
unknown, inaccessible and internal `vbu:*` labels are never preselected.

### Task list priority filter

Today, Active work, Finish in period, Long term and Jobs support one selected priority. **All priorities**
disables the filter; **No priority** selects only unset priority, not all tasks.
The filter combines with project and, outside Jobs, label filters.
Changing a filter resets pagination to page one without clearing other filters.
The URL retains the selection across reloads and Today day navigation.

Filtering happens in the existing Vikunja task request, before Better UI
pagination; it adds no metadata or per-task requests. Future Today dates filter
both real tasks and computed occurrences using their source task priority.
**New task** (including a future day's **Add task**) initializes priority from
the active filter. It never reapplies the value over subsequent edits. Week,
History and public Activity selections do not set task creation priority.

Suggestions are fetched fresh through `taskReuseValues(job:, recurring:)`.
They come from the newest accessible task created by the configured Vikunja
API token owner (not the Better UI login), separately for all four Job/recurring
combinations. Sorting uses creation time, then ID, newest first. History copies
are excluded; ordinary completed tasks remain eligible. The existing user-read,
task-read, and label-read token permissions are sufficient. Lookup failures do
not block task creation; use **Retry previous values** to retry.

No task-creation values are saved in localStorage and there is no Reset autosave.
Old task-creation localStorage records are ignored; they are not read, updated,
or used to change a form. Discussion draft recovery is separate and unchanged.

### Recurring routines

Open **More → Recurring** to see your current routines grouped by how often they repeat.
Within each group, the earliest due task appears first. Use the project or label filter
to focus on one part of your life. **New recurring task** opens the form with Repeat selected.


### Planning windows and active work

**Which dates should I choose?** See the [step-by-step scheduling examples](docs/specs/task-scheduling-examples.md):
shopping by 12:00, a one-hour session, any time from 12:00–18:00, and once during
a month. For “done by 12:00, overdue afterwards”, choose **Do once**, set
**Deadline** and **Deadline time**, and leave Job off. No duration is needed.

Create and full Edit include **Reminders → Add reminder**. Choose a date and time
in your Vikunja timezone; edit or remove rows before saving. Reminders do not
change the plan or Today membership. Existing relative reminders are preserved
and can be removed or explicitly replaced with a specific date/time. Delivery
depends on Vikunja notification settings. See [reminder semantics and verification](docs/specs/task-reminders.md).

Frequency and availability can be combined. For a weekly report, choose
**Repeat**, set the first due date to Friday, and choose Monday via **Change availability**. The report appears in Active work from Monday through its due
time. Completing or skipping it advances the same Vikunja task. Its next start
keeps the same number of local calendar days before the next due date and preserves an optional local start time. By default the first occurrence is available today, or on its due day for a backdated entry.

One-time tasks can have a **Planning window** independently of an optional
**Deadline**. On New task, choose **Do once** and set **Planned finish**.
The availability row shows the effective start. Choose **Change availability** for a different day or **Use automatic start** in the calendar to restore the default. The calendar offers an optional start time. Full Edit keeps Start, End and Due date/time fields directly visible; inline Plan preserves existing clock times when changing dates.

- **Available from** is native `start_date`; **Planned finish** is `end_date`.
  A flexible date range ends at 23:59:59 on its final local day unless you set a finish time.
- **Deadline** remains `due_date`. A planned finish cannot move beyond its
  calendar day. The deadline's exact time remains binding.
- **Active work** shows unfinished bounded windows available now, ordered by
  planned finish. Finish the whole task once; returning for another session does
  not require completing or recreating it.
- **Today** includes one-time planned finishes and all deadlines before
  tomorrow. Earlier unfinished work stays above a divider. **Missed plan**
  differs from a red **Overdue** deadline. Reaching the start alone does not
  put a month-wide plan in Today.
- **More → This month / This year / Custom period** opens **Finish in period**.
  A task matches either its planned finish or deadline and appears once. Current
  periods retain earlier backlog; historical/future periods show only their range.
  Filters and custom dates remain in the URL; saved named tabs are not implemented.

Today, Active work and period lists refresh each minute while visible. Dates use
the Vikunja user's timezone and configured week start. Existing timed or partial
schedules remain unchanged until edited. No new persistence or planning labels
are introduced. Jobs and recurring-task completion rules remain unchanged.
See [ADR-009](docs/decisions/0009-task-planning-windows.md) and the
[implementation contract](docs/specs/task-planning-ui-proposal.md).

### Active work badge

**Active work** in the sidebar and **Active** in the mobile bottom bar always
show how many tasks are currently active across your accessible projects,
including a visible zero. Inside Active work, the count beside the title
follows the selected filters. [Active work counts](docs/specs/task-planning-ui-proposal.md#active-work-total)

### Today badge

The Today navigation badge counts unfinished tasks across all accessible
projects using the same planned-finish/deadline policy as Today, including its
backlog. A task meeting both conditions counts once. Completed tasks and
computed future occurrences do not count. Page filters do not narrow the badge.
The additive GraphQL `todayTaskCount` supplies it; `actionableTaskCount` retains
its previous overdue-or-started contract for existing consumers.

Both badges load independently of the page. They refresh after task mutations,
page navigation, returning to the browser tab, and every minute while visible.
External edits and time boundaries can therefore take up to one minute to appear
in a continuously visible tab. `cache-and-network` keeps the last known number
visible while updating; only the first uncached read shows a skeleton. Each badge
marks revalidation as busy and its tooltip identifies the last known count.
`?` means unavailable. Today hides a confirmed zero and reserves its space.

### Editing tasks and adjusting dates

Schedule is the default landing page, logo destination and PWA start page.
Signing in preserves an explicitly requested page. Otherwise it opens Schedule.

**Previous day**, **Next day**, and **Today** navigate by calendar date in the
Vikunja user's timezone. Today keeps its overdue queue. Other dates show only
that day's real tasks and read-only **Computed** scheduled cycles, assuming
earlier cycles are completed. Completion-relative recurrence is not predicted.
Project and label filters remain selected; **Add task** prefills the selected
date. No occurrences are created by browsing future dates.

Week list starts at the top and never auto-scrolls on entry or refresh. Its **Today**
button explicitly returns to the current week and scrolls to today's heading.

**Long term** replaces **No date** and includes both **Later** (active tasks due
strictly after now plus seven calendar days) and **No deadline** tasks. The
cutoff uses the Vikunja timezone, including DST. Later tasks sort by due time;
undated tasks follow, sorted by priority (highest first), then project, title and ID.
These sections share pagination and project/label filters.
Existing `/unscheduled` links open Long term; GraphQL `UNSCHEDULED` retains its
original no-deadline behavior. The additive `LONG_TERM` scope provides both.

On an active task page, click the title or description to edit it in place.
Times default to 24h everywhere, including time inputs, task lists, comments,
schedule previews and public snapshot timestamps. `APP_TIME_FORMAT=12h` enables
AM/PM. Time inputs accept `HH:mm` or four digits (for example `2107`); in 12h
mode, select AM/PM beside the hour/minute field. Stored values remain canonical
24h times. Invalid or incomplete input cannot submit the previous valid time.

The description editor includes the formatting toolbar and keyboard shortcuts. Links and
media controls stay interactive. Title Enter saves and Escape cancels; description
newlines never submit. **Save** confirms an edit; Cancel leaves the task unchanged.
Click Properties values to edit priority, project, labels, Job/recurrence and dates
in compact popovers. Empty labels and dates are editable too. Timezone is
informational and Overdue is calculated. Status uses normal completion/renewal and
Undo rules. Only one inline field can be edited at once. Unsupported description
formatting is preserved and requires editing in native Vikunja.

The full **Edit** page remains available for larger changes, schedule shifts and
duration adjustments. **Save changes** writes that form.
Recurring edits affect the live task and future projections, never completed
history. Completed tasks remain read-only.

When only one date can move, the action names it, for example **Shift
deadline** or **Shift start**. New task keeps planning dates in place when
shifting a deadline. Session end and due follow a shifted start using the
configured durations. In Edit with several dates, **Shift schedule** offers
**Whole schedule** or a specific field. Choose Earlier or Later and enter a
whole-minute duration. Missing dates stay empty.

The preview is not saved automatically. **Apply shift to fields** updates the
visible date fields and clears the shift amount to prevent accidental repeated
shifts. **Save changes** saves those fields. Saving an unchanged task succeeds
after confirming its current state; changing only Job mode still updates its
marker label. A failed confirmation remains an error, not a successful save.

Duration and completion-window inputs accept **minutes, hours, or days**. Four
hours is stored as 240 minutes; changing units preserves the duration. In the
editor, **Set duration and extra time** recalculates End and Due from
Start. Timed durations use elapsed time: one day is 24 hours, including across
DST. Whole-day shifts of a date-only deadline use calendar days.
Other shifts start at 23:59 local time. An hour later than 18 December without
a time is 19 December at 00:59. Ambiguous or
nonexistent local times are rejected; the Vikunja user timezone is authoritative.
Shifts into a repeated DST hour are rejected in the preview before Apply is
enabled, since the form cannot distinguish the two occurrences of that hour.

The editor rejects a task changed since it was loaded and keeps your draft.
**Reload task and discard edits** explicitly replaces the draft with fresh
data. Vikunja stores task fields and marker labels through separate requests;
if a metadata update fails, the app reports partial success and asks you to
reload before retrying. It never reports that failure as a successful save.

Primary navigation includes **Schedule**, **Today’s tasks**, **Active work**
and **More** on phones. Signed-in Activity pages retain the app navigation.
Guest charts use the public aggregates.

Month is no longer a navigation tab. Existing `/month` links redirect to Week.
The GraphQL `MONTH` scope remains available for existing consumers.

### Task labels

In **New task** or **Edit**, use **Labels** to select existing Vikunja labels.
Enter a title and choose **Create or reuse label** to create one and select it.
Saving the task applies the selection; unchecking a label removes only its
association with that task, not the label itself. Completed history stays read-only.

**Today**, selected days and **Long term** have a single **Filter by label** control. It includes
tasks with that label and combines with the project filter. **All labels** clears
the filter. This searchable combobox filters locally as you type; only selecting
a label changes the task filter. Its scrollable list stays within the viewport,
and long label titles wrap without widening the page. Escape cancels the search.
The label ID is stored in the URL and retained through pagination and
return navigation. Duplicate titles show their IDs; titles are not identifiers.

Internal `vbu:*` labels are hidden from these controls and protected on
the server. Only the exact `vbu:job` marker identifies a Job. **Breaking change:**
`job` is now an ordinary, visible, editable and filterable label, not a Job alias.
Existing tasks carrying only `job` no longer appear as Jobs, including in the
Glance integration. No existing labels or tasks are renamed or modified at startup.
Namespace protection ignores case and surrounding whitespace; Job classification
requires the exact canonical marker.

Labels are not remembered between task creations.
Creating a label is a separate action: it
remains in Vikunja if you abandon the form. Retrying reuses an exact existing title
(the lowest ID when duplicates exist); simultaneous creation from different
clients can still create duplicates.

Up to 50 selected IDs and label titles up to 250 characters are accepted. The
existing `labels` (`create`, `read_all`) and `tasks_labels` (`create`, `read_all`,
`delete`) token permissions are sufficient. Missing permissions are shown as
errors, not empty successful results.

If task creation succeeds but label attachment cannot be confirmed, **Task
created** offers **Review task labels**. Edit that task instead of creating it
again. An uncertain edit requires reloading before retrying. Existing GraphQL
clients may omit `labelIds` to preserve labels on edit; an empty list clears only
ordinary labels. `taskLabels` and `createTaskLabel` use the app session, with CSRF
protection for creation. `tasks(input: {labelId: ...})` accepts label filters only
for `TODAY`, `UNSCHEDULED` and `LONG_TERM`; creation payloads expose nullable `labelError`.

**Schedule** opens after sign-in unless you followed a specific link.
On phones, swipe left for the next day or right for the previous day.
**Today** returns to the current date. Larger screens open the seven-day grid.
Choose **Day**, **Week** or **Week list** in the shared toolbar. **Recurring only**
and **Hide completed** stay in the URL for Back and Share. **Full hours** is
temporary. The separate
**Today’s tasks** list includes earlier unfinished work. Schedule places timed
sessions on the hour grid, flags deadlines and groups dated work without a
booked interval below. Use **Colors and symbols** for the legend.

`week(input: {schedule: true})` includes recorded completions and skips.
It also previews From completion repeats assuming on-time completion.
The list keeps these repeats unprojected. See the
[schedule specification](docs/specs/weekly-ledger.md#day-and-week-schedule).

`day(input: {date, projectId, labelId})` reuses that server-side projection engine
for one local date, within ten years of today. It returns `day`, `isComplete`
and `issues`. Calendar reads are bounded by the existing candidate limit and
10,000 computed occurrences per response. Exceeding either limit reports an
incomplete result instead of silently truncating the schedule. The browser
never calculates recurrence or calls Vikunja directly.

List/calendar operations omit full task descriptions; details and editing still
load them. Independent session/project/list reads run concurrently. The backend
waits for timezone and selected-project authorization where necessary, coalesces
in-flight metadata reads, and loads remaining task pages with bounded concurrency.
There is no stale server result cache added by these views.

## Architecture and security boundaries

```text
Authenticated React UI -> same-origin Go GraphQL API -> Vikunja REST API v2
Anonymous activity UI -> fixed Go public snapshot GET -> Vikunja REST API v2
```

The Go server embeds the static Vite build. Frontend source, metadata, and the
lockfile stay in Git; `internal/web/assets/dist` is an ignored build artifact
created before Go compilation by Task, CI, and the Docker frontend stage. The
authenticated browser workflows use same-origin GraphQL. The user supplies a
personal token once at sign-in. Only Go calls Vikunja. The accepted anonymous activity boundary uses two fixed,
parameter-free REST snapshots so a reverse proxy or CDN can reuse the same
aggregate across visitors. See
[ADR-008](docs/decisions/0008-public-activity-http-cache.md). Signed-in activity
uses fresh private GraphQL reads; anonymous activity uses the fixed public GETs.

Open Better UI through your browser or home-screen shortcut. Sign in with a
personal Vikunja API token from **Settings → API Tokens**. Go verifies the
profile and uses that token for every private operation, including attachment
downloads. Two people on the same server see their own projects and can make
only the changes permitted by their token and project access.
[Login, WireGuard and migration](docs/specs/personal-token-login.md)

A separate read-only integration endpoint accepts a caller-provided Vikunja
API token for server-to-server dashboards. It never exposes browser mutations
or replaces the app session boundary. See
[ADR-004](docs/decisions/0004-read-only-jobs-integration.md).

The app is stateless. It uses an encrypted, expiring HttpOnly session cookie and
stores tasks, recurrence metadata, and history only in Vikunja. The exact
recurring-history design is documented in
[ADR-001](docs/decisions/0001-recurring-history-snapshots.md).

Task lists keep Apollo-cached rows visible only while performing a mandatory
fresh read. The backend overlaps independent Vikunja calls, coalesces duplicate
metadata reads only while they are in flight, and does not retain a TTL cache.
Background refreshes that finish within one second stay silent. A slower
refresh uses a fixed toast, so task rows do not move; it closes on success and
becomes an error toast on failure while cached rows remain visible. Initial
loading and initial errors stay in the page because no cached list exists.
Initial task and discussion loading uses content-shaped skeletons instead of
flashing loading text. The header reserves its timezone line. Comment counts
keep cached values during refresh, using inline placeholders only when unknown;
no extra per-task request is made. Count slots have identical skeleton/value
dimensions. Counts above 999 display `999+`, with exact values in accessible labels
and tooltips.
Each task-list skeleton includes three badge placeholders. Comment counts sit
at the left of the badge row; badges wrap on mobile without clipping titles or labels.
Discussions keep the editor and previous comments visible while a fresh page
loads, with an “Updating comments…” indicator. Failed reads clearly identify
retained comments as older results. Motion effects respect reduced-motion settings.
See [ADR-005](docs/decisions/0005-fresh-task-loading.md) and the
[performance guide](docs/performance.md) for the exact request graph,
benchmarks, and safe latency logs.

Static responses use URL-safe cache boundaries: content-hashed `/assets/*`
files are public and immutable for one year; the favicon and web manifest are
public for ten minutes; HTML routes are private and revalidated. GraphQL,
integration, health, and readiness responses are not stored. The application
does not add a persistent task cache or server-side task cache. Configure Brotli
or gzip at the production reverse proxy.

The public-activity design provides shared-cacheable
`/public/v1/activity` and `/public/v1/all-time-activity` JSON snapshots while
keeping signed-in activity on uncached GraphQL. These fixed GET resources are
the only anonymous browser-data exception; they accept no filters or cache-key
parameters.

The same design uses Go-rendered, shared-cacheable HTML for the root
and anonymously enabled activity pages, progressively enhanced by the existing
React application. Public pages identify themselves as one deployed instance,
not as a separate upstream product website. Deployment-specific structured-data
IDs use `APP_PUBLIC_URL`; the shared software and source identities use the
repository URL. They expose canonical metadata, Open Graph, JSON-LD,
robots/sitemap discovery and a visible MIT-licensed open-source link to
the [GitHub project](https://github.com/RevoTale/vikunja-better-ui). Private app
routes remain excluded from indexing. See ADR-008 for the exact boundary.

Optional `APP_PUBLIC_URL` is both the validated
canonical origin and explicit permission to index root. Without it, root remains
`noindex`; the activity flags cannot independently make pages indexable without
a canonical public origin.

### Home-screen installation and offline launch

Open Better UI over HTTP or HTTPS. When the browser offers installation, use its install or Add to Home Screen action.
It opens on Today with platform-specific icons and safe-area-aware navigation.
On a secure browser origin, a production service worker caches only the interface and static build files
for faster repeat loads. Offline launch shows a connection message and Retry;
tasks, sessions, attachments and mutations are never cached or queued.
Downloaded updates wait until existing app tabs close, preserving open editors.
A private HTTP IP supports online workflows over WireGuard. Browser support for installation varies and offline launch requires a secure context. See [PWA behavior and limitations](docs/pwa.md).

## Configuration

Copy `.env.example` to a local, ignored `.env` file and replace every example
secret.

For a private installation, see the [WireGuard IP example](docs/architecture.md#operating-over-wireguard).
See the [token login configuration](docs/specs/personal-token-login.md#deployment-configuration) for migration and origin selection.

| Variable | Required | Meaning |
| --- | --- | --- |
| `APP_VIKUNJA_URL` | Yes | Backend transport base URL. HTTP is supported on trusted internal networks, including production; use HTTPS across untrusted networks. |
| `APP_VIKUNJA_PUBLIC_URL` | With HTTP transport in production | Public native Vikunja base URL, including its base path, for task references and stored image URLs. Defaults to `APP_VIKUNJA_URL`. HTTPS is required in production. |
| `APP_VIKUNJA_API_TOKEN` | For anonymous activity | Dedicated read-only token for enabled public activity snapshots. Private reads, writes and downloads use the signed-in user's token. |
| `APP_SESSION_SECRET` | Yes | Base64 value decoding to at least 32 random bytes. |
| `APP_TRANSCRIPTION_PROVIDER` | No | One OpenAI-compatible speech provider as a JSON object. See [Voice messages](#voice-messages). |
| `APP_HTTP_ADDR` | No | Listen address; defaults to `:8080`. |
| `APP_LOG_LEVEL` | No | `debug`, `info`, `warn`, or `error`; defaults to `info`. |
| `APP_MCP_ENABLED` | No | `true` enables the in-development remote `/mcp` endpoint; `false` by default. Uses each caller's Vikunja API token, never the app token. |
| `APP_MCP_FALLBACK_TIMEZONE` | No | Optional IANA timezone, e.g. `Europe/Kyiv`, for MCP bots with an empty profile timezone. Empty disables fallback. Populated profile values always win; ordinary users never use it. Invalid values (including host-dependent `Local`) fail startup, even when MCP is disabled. |
| `APP_TIME_FORMAT` | No | `24h` (default) or `12h` (AM/PM). Controls displayed times and time inputs independently of browser/OS preference. Restart the service and reload the app/PWA after changing it; no frontend rebuild is needed. |
| `APP_PUBLIC_URL` | No | Canonical public origin and explicit SEO opt-in. HTTPS is required outside development; only loopback HTTP is accepted in development. Paths, query strings, fragments and credentials are rejected. Leave unset to keep root out of the sitemap and search indexes. |
| `APP_PUBLIC_ACTIVITY_ENABLED` | No | `true` enables anonymous `/activity`; `false` (default) still allows signed-in users. |
| `PUBLIC_ALL_TIME_ACTIVITY` | No | `true` independently enables anonymous `/all-time-activity`; `false` (default) still allows signed-in users. This intentionally uses the requested unprefixed name. |
| `APP_ENV` | No | `development`, `test`, or `production`; defaults to `production`. |
| `APP_ALLOWED_ORIGIN` | For proxies, DNS names or port translations without a configured canonical origin | Browser-facing origin, e.g. `http://10.77.0.20:8080` over WireGuard or `https://tasks.example.com`. When omitted, production uses an explicit `APP_PUBLIC_URL` or the directly contacted private/loopback socket IP and port. Development defaults to `http://localhost:5173`. |

Choose permissions for each user's token according to the features they use:

| Permission group | Actions |
| --- | --- |
| `other` | `user` |
| `other` (optional author avatars) | `avatar` |
| `projects` | `read_all` |
| `tasks` | `create`, `read_all`, `read_one`, `update`, `delete` |
| `labels` | `create`, `read_all` |
| `tasks_labels` | `create`, `read_all`, `delete` |
| `tasks_comments` (Discussion) | `create`, `read_all`, `read_one`, `update`, `delete` |
| `tasks_attachments` (Discussion media) | `create`, `read_all`, `read_one` |
| `tasks_relations` (subtasks and related tasks) | `create`, `delete` |

Login checks the current profile with `other:user`. Read-only users can omit
write permissions. To revoke access, revoke that token in Vikunja. Separate
tokens for a phone and laptop allow independent revocation. During upgrade,
users with old shared-login cookies must sign in once with a personal token.
Keep the browser origin, `APP_VIKUNJA_URL` and `APP_SESSION_SECRET` stable
across replicas and redeploys. Changing the upstream transport address or base
path requires users to sign in again before Go sends a personal token there.

### Mobile layout and creation drafts

Task rows use compact spacing with the same reserved geometry for loading
skeletons. Long titles and badges can still wrap; completion controls retain
their mobile touch targets. Today and Long term put project and label filters
side by side, with shorter controls on desktop.

Create/edit grids constrain long project names instead of widening the page.
Code and tables scroll inside their rich-text container. Background settings
refreshes, including failed refreshes, keep the ready creation form mounted:
already-entered title and description are not replaced by loading placeholders.
This does not add automatic field reuse or persistent task drafts.

### Public activity

Signed-in users can open `/activity` from **More** regardless of configuration.
Set `APP_PUBLIC_ACTIVITY_ENABLED=true` and restart the service only when anonymous
access is wanted. Leave it disabled if completion patterns and the configured
timezone must not be public.

The page shows an **On-time completion** percentage, daily completion counts and
a priority distribution with counts and percentages for **today and the previous
thirteen calendar days**, in the Vikunja
API token owner's timezone. It counts all completed tasks accessible to that
token, including completed Jobs and stored recurrence-history snapshots.
Skipped occurrences and renewed live tasks are excluded. Completion time
(`done_at`), not due date, determines the day. Tasks deleted from Vikunja cannot
be included; native recurrence without stored snapshots has no recoverable history.
The daily chart uses two seven-day rows, with weekday, date and count aligned
in each column.

On-time completion is the share of **completed tasks with a deadline** whose
`done_at <= due_date`, grouped by completion day. For example, three on-time
and one late completion produce 75%; a task without a deadline is excluded.
Exact-deadline completion counts as on time. Missing samples show **No data**,
not 0% or 100%. A 14-day line chart uses a fixed 0–100% scale and breaks at
days without samples instead of interpolating them. Weekday and date appear
below each point; percentage labels remain visible. On narrow screens the
chart scrolls horizontally inside its card, including with the keyboard.
Exact on-time/eligible counts are available as point tooltips and in the
screen-reader summary; the period
percentage uses the combined sample, not an average of daily percentages.
Priorities are not weighted. The latest day is partial as of the snapshot.

This measures timeliness among completed work, **not the fraction of planned
work completed** or personal quality of life. Unfinished overdue tasks are not
in the denominator, and clearing old overdue tasks can lower the percentage.
Stored recurrence-history snapshots retain the original due date; skipped and
renewed live tasks stay excluded. Deleted tasks, later deadline edits, missing
snapshots, and native recurrence completed outside Better UI can change or limit
the available history.

Only aggregate counts, percentages, dates, timezone and snapshot timestamps are exposed.
Titles, descriptions, task IDs, users, labels and project names are not public.
There are no project, date-range or label filters. URL parameters do not change
the aggregation. Existing `other:user` and `tasks:read_all` token permissions
are sufficient; the browser never receives the token.

One anonymous server-side aggregate is cached for **one hour** per process.
Public HTML and JSON advertise the remaining shared-cache lifetime, so a proxy
or CDN can serve repeat anonymous requests without reaching Go. Reload after
expiry to request a newer snapshot; the displayed timestamp identifies the
data's age. A cold refresh makes one user lookup and one request per
100 completed tasks, without fetching individual tasks, comments or attachments.
Cache hits make no Vikunja requests, and simultaneous misses share one refresh.
Tasks are reduced one page at a time, not retained in a cache or database.
The on-time metric reads `due_date` from those same responses: it adds no
upstream requests, task-detail fetches, or upstream response bandwidth.
For 10,000 completions and an effective page size of 100, a cold refresh needs
101 requests (one user lookup and 100 task pages); cache hits need none.
If Vikunja caps pages at 50 records, the same scan needs 201 requests.
The aggregate may be up to one hour old, including across midnight; the visible
dates and snapshot timestamp identify the actual window. It is not a live feed.

Refreshes have a 20-second deadline, a 1,000-page safety limit and the client's
bounded response-size checks. Failed refreshes return a safe error, not partial
counts, and have a 30-second retry cooldown. Signed-in views bypass this cache
and calculate current data through GraphQL with `private, no-store`. Use normal
reverse-proxy rate limits for public traffic; fixed queries do not eliminate
network-level DoS.

### All-time activity

Signed-in users can open `/all-time-activity` from **More** regardless of
configuration. Set `PUBLIC_ALL_TIME_ACTIVITY=true` and restart only to allow
anonymous access. Public access is **off by default**, independently of
`APP_PUBLIC_ACTIVITY_ENABLED`.
Both public views use the API token owner's accessible tasks and timezone.
The page exposes only anonymous weekly completions, on-time percentages and
priority totals. Weeks start Monday; the current week is partial. The on-time
definition and history limitations above also apply here.

Anonymous HTML and JSON expose only the latest 13 weeks plus all-time and
priority totals, keeping the response bounded regardless of account age. They
have no filters or request parameters. Signed-in GraphQL views load the complete
aggregate and browse 13 weeks at a time locally.

Choose one or several priorities in **Included priorities**; all are checked
initially. Each option explicitly says **Included** or **Excluded**, while the
summary reports both totals. **Include all** restores the full view and
**Exclude all** produces no data rather than silently selecting everything.
Every chart and total uses the same selection; on-time percentages
divide selected on-time completions by selected completions with deadlines.
Authenticated filtering is local, with no new GraphQL/Vikunja requests or
separate cache entries. Each authenticated week carries at most six priority
cohorts, not task records; anonymous weekly rows contain totals only.
Weekly points sit at the center of Monday–Sunday intervals and display both dates,
including across month/year boundaries. Filtering keeps empty calendar weeks.

The server makes **one all-history paginated scan per hour**, not a query per
week or per task. It reduces at most 100 tasks at a time into weekly counters;
Vikunja may cap the effective page size at 50. For example, 10,000 records need
101 requests at size 100, or 201 at size 50, including the user lookup. Cache
hits add zero Vikunja calls. There is no public group-by or task-field projection
endpoint in the [pinned Vikunja 2.8 API](https://raw.githubusercontent.com/go-vikunja/vikunja/v2.8.0/pkg/swagger/swagger.json).

Abuse protections are per process: one coalesced refresh, at most 16 concurrent
readers, 20 reads per second, a 20-second scan deadline, 1,000 pages, 4 MiB per
upstream response and at most 5,200 calendar weeks. GraphQL complexity prevents
duplicating the full response through root aliases. Exceeding a safety limit
returns unavailable, **never a truncated all-time result**. Failures have a
five-minute retry cooldown; an expired successful snapshot is not served as fresh.
The anonymous aggregate cache lasts one hour, including after task deletion or
permission changes. Signed-in views do not reuse it: every GraphQL HTTP response
remains `private, no-store` and is calculated from a current bounded scan.
Nothing is persisted; sessions and user-specific data never enter public caches.

These controls bound application work, not network-level DDoS. Apply connection,
body-size and request-rate limits at your reverse proxy/CDN. Multiple replicas
each have their own cache and rate budget. No additional token permissions are
needed beyond `other:user` and `tasks:read_all`.

### Subtasks and related tasks

Open a task, then use **New subtask** to create a child or **Link subtask** to
attach an existing task. **Link task** in Related tasks adds a symmetric native
Vikunja relation. Search by title or ID; results are paginated. Open a child to
navigate back to its parent. Unlinking asks for confirmation and deletes neither
task.

For more than five subtasks or related tasks, the task page shows five with open
tasks first. **Show 56 more** opens all 61 links in that group. Filter by status
or search by title or ID. Enter `#123` for just that ID. The link and the unlink
confirmation show the ID so repeated titles remain distinguishable. See the
[task page rules](docs/specs/inline-task-editing.md#long-relationship-lists).

New children copy only project, priority and ordinary labels, once. Expand
**Properties** to change those values before creating. Dates, Job, recurrence,
description and internal `vbu:*` labels are not copied. Creation leaves the form
open for another child. Escape closes it. If linking fails after creation,
**Retry linking created task** reuses the created ID without creating another task.
An unconfirmed creation keeps the draft and blocks resubmission: check the task
list, then explicitly confirm no task was created to unlock that same draft.
Validation or access rejections leave the draft editable.

Better UI rejects self-links, cycles and adding another parent. Multiple parents
created elsewhere are displayed for explicit cleanup. Checks cannot lock out
concurrent edits from another Vikunja client. Completing or deleting a parent
does not complete or delete its children. Parent and child links stay on the
live task. History snapshots can inherit **Related** links during renewal.
Better UI protects those snapshots from linking and unlinking.

Relations load independently, with one upstream task read for the section.
Each response is limited to 1,000 supported related-task summaries; hierarchy
checks stop after 1,000 distinct ancestors or ten seconds. Larger graphs report
an error rather than silently returning a partial successful result.

Saving a description or comment through Better UI adds **Related tasks** for new
task references. Both HTML links and visible plain URLs are recognized. Better UI
trusts the verified browser origin described under Configuration and the native
origin from `APP_VIKUNJA_PUBLIC_URL` (or `APP_VIKUNJA_URL`),
including the configured native base path. Supported paths are `/tasks/{id}`,
Better UI's `/discussion` and `/edit` suffixes, and relative `/tasks/{id}` links.
Queries and fragments do not change the target. External origins, self-links,
code, generated reply quotations and hidden metadata are ignored. Ordinary
blockquotes are content, not generated replies. No pasted URL is fetched.

Edits consider only newly introduced targets. Removing text never unlinks tasks,
and unrelated text edits do not recreate a manually removed link. Native-client
edits and old content are not scanned in the background. The workflow processes
at most 20 unique targets and 512 KiB of content, with a five-second linking budget.
Oversized or incomplete previous content is not rescanned; a warning requests
manual review. Same-task writes run sequentially; target/access reads use the
existing bounded relation workflow.

Content remains saved if linking fails. A persistent **Saved; some task links need
attention** notice offers **Retry links** for failed targets only. Repair rereads
the persisted description/comment and checks access; it never reposts the comment
or recreates the task. Reloading/dismissing the notice does not store a repair
queue; links can still be added manually. Existing `tasks_relations:create`
permission is sufficient for automatic linking.

### Task discussion

Open a task to read its formatted description, inspect its properties and join
the discussion below. **Complete** is the primary action, with the existing Undo
rules; recurring tasks complete one occurrence and retain the series discussion.
**Edit** and **Skip** stay visible; **Extended** and **Delete** are in the `…` menu.
Delete still requires confirmation. The description's visible Edit action leaves
its text selectable and its links clickable. On wide screens, properties sit
beside the description; on phones, they appear before relationships and discussion. **Edit** keeps
the existing task editing workflow. Creation and editing use the shared rich-text
editor for descriptions, including emoji, code, tables and formatting. An untouched
description is submitted exactly as loaded, not reserialized on focus. Unsupported
native formatting is read-only here so other field edits cannot discard it; edit
that description in Vikunja. Paste, drop or choose an image directly in the description. During creation the image
stays in the browser until you submit. If an upload fails, keep the tab open and
retry on the created task. In an existing task the upload creates an attachment
immediately. Save inserts it into the description.

The creation mutations accept `descriptionFormat: HTML` for rich descriptions.
Omitting it keeps the existing `MARKDOWN` conversion behavior for API callers.
Task updates continue to use Vikunja's stored HTML representation.

Choose **Discussion** for the separate conversation page. Both views share the
same **Sort comments** selector: **Oldest first** reads the conversation in
chronological order; **Newest first** shows recent comments first. Changing
order returns to the first page without clearing the draft. **Refresh** shows
a spinner only if the request is still pending after one second. Before that,
the button keeps its normal appearance while blocking duplicate clicks. A fast
response goes directly to a checkmark with **Updated**, shown for two seconds.
A failed refresh shows an error, never a success confirmation.

Comments use separate, subtly bordered cards with a contrasting surface and a
divided action row, in both light and dark themes. Loading placeholders follow
the same card outline; keyboard focus adds a ring without resizing the comment.

Use **Insert emoji** to search Unicode emoji, including skin tones and joined
sequences. Typing a shortcode such as `:thumbsup` offers suggestions: choose one
with arrow keys and Enter, or click it. Escape dismisses suggestions without
changing the text. Code and URLs stay literal. Emoji are normal text in saved
HTML, not reactions or externally hosted images. The English Emojibase dataset
is a separate on-demand editor chunk; the PWA may pre-cache it in the background.
No third-party CDN is contacted.

Discussion links are underlined and colored in both themes. Pasted HTTP(S) and
`www.` URLs become links immediately; typed URLs convert after Space or Enter.
Localhost, IP addresses and ports are supported. Incomplete URLs and code stay
literal. Paste a URL over selected text to keep that text as its label. Click an
editor link or use **Link** / **Cmd/Ctrl+K** to open, edit or remove it.

Same-origin Better UI task links resolve through GraphQL during editing and save
the task title as a snapshot. Other origins, including native Vikunja URLs, stay
ordinary links. Lookup failures never block publishing. Delayed results cannot
overwrite edited or removed links, or change a submitted draft. Saved titles do
not follow later task renames; the destination still identifies the same task.
Published comments perform no title lookups. Legacy plain URLs become clickable
for display only, without changing stored HTML. Links open in a new tab with
opener protection; custom labels are preserved.

Comment cards use compact spacing and a single 44px Reply action row without
extra vertical footer padding. Loading placeholders match the card padding.

The **Comment actions** (`…`) menu contains **Copy link to comment** and **Copy
content as Markdown**. Authors also have **Edit** and **Delete**, with deletion
confirmation. **Reply** remains directly visible. Copy success shows a temporary
checkmark; clipboard failures show an error. Direct links retain their target
through login and open an original-comment dialog if the comment is outside the
loaded page. Deleted or inaccessible targets show the existing unavailable state.

Markdown copying preserves standard text formatting and code. Rich structures
without a faithful Markdown representation retain sanitized HTML, including
tables and media. Attachment links still require app access; copying does not
make attachments public. Unsupported native content cannot be copied as Markdown
or edited here; use native Vikunja instead. Thread subscriptions, resolution and
task/subtask creation from comments are not part of this menu.

Both views share comments, reply navigation and browser-local draft recovery. A discussion
loading error does not hide task details. Write formatted comments, add links,
reply with a quote, or edit and delete your own comments. Deletion asks for
confirmation. The token needs the `tasks_comments` permissions listed above.

The editor supports headings, lists, checklists, quotes, tables, separators,
safe links, inline code and code blocks. **More formatting** includes underline,
strikethrough, highlight, subscript and superscript. Code blocks have language
selection, syntax highlighting and **Copy code**. Successful copying shows a
green checkmark and **Copied** for two seconds without changing button width.
If clipboard access fails, a visible message suggests selecting and copying
the code manually; no success checkmark is shown. Pasting into code preserves
literal text and whitespace. Select a table cell to add/remove rows or columns.
Formatting buttons have icons and show when active. Click **Underline**, **Bold**
or **Inline code**, then type; click again to turn it off. Selected text is
formatted in place. **Code block** is separate from inline code. Heading, quote
and list buttons also toggle back to a paragraph. **Undo** and **Redo** are
disabled when there is no corresponding editor history. Link editing preserves
the selected text while you enter a URL.
Markdown shortcuts include `# ` for headings, `- ` for bullets, `[ ] ` for
checklists and a fenced-code prefix. Type three backticks on an empty line of
a normal paragraph: the third backtick immediately opens a code block. No Space
or Enter is needed. Choose the language with **Code language** afterward.
This also works after Shift+Enter, retaining the preceding text. Undo restores
the literal fence; Redo restores the block. Pasted text stays literal, including
backticks. A pasted fence (optionally followed by `js` or another language)
can still be converted explicitly with Enter or Space. Use **Continue writing**
to leave the code block.

Editor and saved comments share Tailwind typography: readable body text,
proportional headings and inline code, and block-level monospace code with
horizontal scrolling. Lists, tables and code padding scale with their text.

Replies are ordinary Vikunja comments with a source quote and original ID.
Task lists show a small discussion icon at the left of the metadata row,
with flexible space before the right-aligned, wrapping badges.
It shows the total number of comments,
including replies. Click it to open Discussion. Zero/unknown counts and computed
occurrences do not show the indicator. Counts arrive with the task-list request
through Vikunja's `expand=comment_count`, without per-task comment requests.
Main comment headers and quoted replies show the author's name and Vikunja avatar, with
initials while loading or if the photo is unavailable. Enable `other:avatar`
on the backend token for photos; missing access does not block comments.
Avatars are cached in memory for the current app session, not stored locally.
Click the small arrow beside the author (**View original**) to jump to its
original. Off-page originals load in a dialog. Follow quote arrows through a
chain; **Back to reply** retraces your steps. Closing the dialog returns to
your starting comment. Your draft stays unchanged. If an original is unavailable,
the quote remains readable and you can retry or go back.
Native comments with unsupported structures or styles remain read-only here;
edit them in Vikunja to avoid losing content. Native Vikunja 2.5 displays
highlight/subscript/superscript as plain text and removes these formats on save.
The composer warns when these formats
or media players are used; keep editing them in Better UI.

#### Images, audio and video

Open **Media and attachments** to upload a file or choose an existing task
attachment. You can also paste or drop a file. The file picker works on mobile.
Add alternative text to images. Audio/video use native controls, without
autoplay; codec support depends on the browser.

- One file per upload, at most **20 MiB**; Vikunja may impose a smaller limit.
- Images: PNG, JPEG, GIF, WebP. No SVG, HEIC, arbitrary remote images or embeds.
- Audio: MP3, WAV, Ogg, FLAC, M4A/MP4 and WebM. Video: MP4, WebM and Ogg.
  Content signatures are checked; this is not a full codec validator or transcoder.
  Free-format MP3 is not detected. Native audio-only WebM may be classified as
  video when reused unless its filename ends in `.weba`.
  FLAC with only a final STREAMINFO metadata block is rejected because Vikunja
  2.5 cannot persist a playable MIME type for it.
- Uploads become **Vikunja task attachments immediately**, before posting.
  Removing a reference, undoing insertion, deleting a comment or abandoning a
  draft does not delete the file. Manage unused files in native Vikunja.
- You can keep typing during upload. Posting waits for it; completion updates
  only that upload's placeholder. An uncertain upload is not retried: check
  **Choose task attachment** and reuse the file, or explicitly allow another upload.
- Native Vikunja displays audio/video as attachment links. Editing there can
  remove the player marker; the link and underlying file remain.

For native image interoperability, `APP_VIKUNJA_PUBLIC_URL` (or its fallback,
`APP_VIKUNJA_URL`) must match the API base
used by the native client, including any path prefix. Stored image references
use native API v1 URLs; Better UI's backend transport uses API v2. Better UI
displays files only through authenticated same-origin media URLs; the browser
never receives the Vikunja token. Responses use `Cache-Control: private, no-store`.
Seeking works only when Vikunja supports the requested byte range.
Attachment deletion permission is not needed.

For a shared Docker network, configure separate transport and public addresses:

```dotenv
APP_VIKUNJA_URL=http://vikunja:3456
APP_VIKUNJA_PUBLIC_URL=https://vikunja.example.com
```

API requests, uploads and image downloads use the internal address. Stored image
references use the public address so the native Vikunja editor can recognize them.
Better UI browsers fetch images through its authenticated same-origin media endpoint.
Existing public image references continue to work without rewriting stored content.
Keep `APP_ENV=production`. The native Vikunja image address and the browser-facing
Better UI origin are separate settings.

Drafts stay in this browser, separately for each Vikunja user, task and edited
comment. **Restore draft** is explicit and disabled once you start editing.
**Discard saved draft** asks for confirmation and removes only that local draft;
posted comments and uploaded files remain. Once you type, **Dismiss draft notice**
only hides the recovery notice and keeps your current text and autosaved draft.
Unavailable storage never blocks typing or posting. A failed save keeps the
text and disables another submission until you check the refreshed discussion
and choose **I checked; allow retry**. There is no automatic write retry.

Comments load oldest first, 50 per page (or the instance limit). **Newest first**
changes upstream ordering; **Refresh** reloads without replacing your draft.
Vikunja orders by creation time; comments with identical timestamps have no
guaranteed tie order. Pagination is not a snapshot if other clients add/delete
comments while you browse.

#### GraphQL API

The authenticated GraphQL API exposes `taskComments(taskId, page, pageSize,
order)`, `taskComment(taskId, commentId)` and `createTaskComment`,
`updateTaskComment`, `deleteTaskComment`.
Mutation inputs require the existing CSRF token. Vikunja attributes a comment to the owner of the signing user's token.

Media adds `taskAttachments(taskId, page)` and `uploadTaskMedia(input)` with an
`Upload` scalar. Send uploads as GraphQL multipart requests with the existing
session, exact Origin and `X-CSRF-Token` header. Metadata and upload remain
GraphQL; only binary GET/HEAD uses `/media/tasks/{task}/attachments/{attachment}`.

Comments remain in Vikunja as HTML. Ordering (`ASC` by default, or `DESC`)
and pagination run in Vikunja, with one page fetched per query. The returned
page size reflects the instance's cap. Editing and deleting remain subject
to Vikunja's author and task permission checks.

HTML is sanitized before display, import and export; only supported content and
safe links are rendered. Existing installations can keep using task views
without comment permissions; only Discussion needs the additional capabilities.
See the [discussion specification](docs/specs/task-discussion.md) and
[API contract](docs/specs/task-discussion-api.md).

## Read-only Jobs integration

`GET /integrations/v1/jobs` exposes the existing Jobs classification and
pagination behavior as JSON for Glance and similar server-to-server
dashboards. It accepts a dedicated Vikunja API token from the caller and uses
it only against the configured `APP_VIKUNJA_URL`. Requests return active Jobs
by default:

```http
GET /integrations/v1/jobs?label=dashboard&page=1&pageSize=30
Authorization: Bearer <Vikunja API token>
```

To request Jobs completed during a caller-defined interval, use a half-open
RFC 3339 range:

```http
GET /integrations/v1/jobs?status=completed&completedFrom=2026-08-24T00%3A00%3A00%2B03%3A00&completedBefore=2026-08-31T00%3A00%3A00%2B03%3A00&label=dashboard&pageSize=100
Authorization: Bearer <Vikunja API token>
```

`completedFrom` is inclusive and `completedBefore` is exclusive. Both are
required with `status=completed`. The caller supplies absolute timestamps, so
it owns week-start, timezone, and daylight-saving calculations. Completed Jobs
are ordered by `doneAt` newest first, then by task ID newest first. Supplying a
completion boundary for active status is invalid.

To build one chronological roster without merging JSON arrays in Glance, use
`status=all`. The completion range limits only the completed part; all active
Jobs remain eligible:

```http
GET /integrations/v1/jobs?status=all&completedFrom=2026-08-24T00%3A00%3A00%2B03%3A00&completedBefore=2026-08-31T00%3A00%3A00%2B03%3A00&sortBy=startAt&sortOrder=asc&label=dashboard&pageSize=100
Authorization: Bearer <Vikunja API token>
```

Both completion boundaries are required. `sortBy` accepts `startAt` and
`finishAt`; `sortOrder` accepts `asc` and `desc`. They default to `startAt` and
`asc` and are valid only with `status=all`. A Job's `finishAt` is its actual
`doneAt` after completion and its planned `dueAt` while active. Missing sort
timestamps always appear last, and task ID provides a stable tie-breaker. The
server loads active and completed Jobs concurrently, merges and sorts the full
bounded candidate set, and only then applies pagination.

The optional `label` parameter is an exact, case-sensitive label-title match.
When present, returned tasks must have both the `vbu:job` marker and the requested
label. An unknown label returns an empty page. `page` defaults to `1`, and
`pageSize` defaults to `30` with a maximum of `100`.

The caller token needs only these Vikunja permissions:

| Permission group | Actions |
| --- | --- |
| `other` | `user` |
| `projects` | `read_all` |
| `tasks` | `read_all` |
| `labels` | `read_all` |

Create a separate token for the dashboard. Pass it in the `Authorization`
header over HTTPS; never place it in a URL or commit it to configuration. The
endpoint does not store, return, log, or use the token for mutations. It also
does not use `APP_VIKUNJA_API_TOKEN`, so results reflect the projects and tasks
visible to the caller token.

Successful responses contain `items`, `page`, `pageSize`, `totalItems`,
`totalPages`, `hasMore`, `isComplete`, and `issues`. Each item contains its ID,
title, description, project, normalized priority, due/start/end timestamps,
`doneAt`, `finishAt`, labels, timezone, overdue state, and absolute Better UI
task URL. Timestamps are RFC 3339 values or `null`; `doneAt` is always `null`
for active Jobs. `finishAt` preserves `dueAt` as the active plan and switches
to `doneAt` as the completed fact. Priorities are `UNSET`, `LOW`, `MEDIUM`,
`HIGH`, `URGENT`, or `DO_NOW`.

### Glance custom API widget

Provide `VBU_URL` and `VIKUNJA_JOBS_TOKEN` to the Glance container through its
environment, then configure a custom API widget:

```yaml
- type: custom-api
  title: Jobs
  title-url: ${VBU_URL}/jobs
  cache: 5m
  url: ${VBU_URL}/integrations/v1/jobs
  headers:
    Authorization: Bearer ${VIKUNJA_JOBS_TOKEN}
    Accept: application/json
  parameters:
    label: dashboard
    pageSize: 100
  template: |
    <ul class="list list-gap-10">
      {{ range .JSON.Array "items" }}
        <li>
          <a href="{{ .String "url" }}">{{ .String "title" }}</a>
          <div class="size-h6 color-paragraph">{{ .String "project.title" }}</div>
        </li>
      {{ else }}
        <li>No matching jobs.</li>
      {{ end }}
    </ul>
```

Glance performs this request from its server, not from the dashboard browser.
Invalid or missing tokens return `401`; insufficient token permissions return
`403`; invalid parameters return `400`; oversized result sets return `422`;
and unavailable or invalid Vikunja responses return `502`.

For a completed-this-week widget, calculate absolute week boundaries in the
same timezone used by the dashboard and provide them to Glance, for example as
`VIKUNJA_JOBS_COMPLETED_FROM` and `VIKUNJA_JOBS_COMPLETED_BEFORE`:

```yaml
- type: custom-api
  title: Jobs completed this week
  cache: 5m
  url: ${VBU_URL}/integrations/v1/jobs
  headers:
    Authorization: Bearer ${VIKUNJA_JOBS_TOKEN}
    Accept: application/json
  parameters:
    status: completed
    completedFrom: ${VIKUNJA_JOBS_COMPLETED_FROM}
    completedBefore: ${VIKUNJA_JOBS_COMPLETED_BEFORE}
    label: dashboard
    pageSize: 100
  template: |
    <ul class="list list-gap-10">
      {{ range .JSON.Array "items" }}
        <li>
          <a href="{{ .String "url" }}">{{ .String "title" }}</a>
          <div class="size-h6 color-paragraph"
            {{ .String "doneAt" | parseTime "rfc3339" | toRelativeTime }}></div>
        </li>
      {{ else }}
        <li>No Jobs completed in this interval.</li>
      {{ end }}
    </ul>
```

Generate or refresh those values at the local week boundary. Better UI does
not infer a timezone from the dashboard request.

Use the same boundary variables with `status: all`, `sortBy: startAt`, and
`sortOrder: asc` when one Glance template should render active and completed
Jobs together. Change `sortBy` to `finishAt` when the roster should follow
planned or actual finish rather than scheduled start.

## Development

Open the repository in its Dev Container first. The container installs pinned
Go, Node.js, pnpm, Task, Playwright, and Docker access. Rebuild the Dev Container
after changing files under `.devcontainer/`.

Run all project commands inside that container:

```sh
task gen        # regenerate gqlgen, GraphQL operations, routes, and build web assets
task gen:check  # prove committed generated source is current
task fix        # format Go and frontend files
task validate   # quality-gate tests, formatting/modernization, lint, types, vet, build
task test       # Go race tests twice with shuffled order, plus frontend unit tests
task e2e:pr     # compact PR browser coverage against isolated Vikunja 2.8.0
task e2e        # complete browser matrix against isolated Vikunja 2.8.0
task demo       # run the complete isolated demo at http://localhost:4180
task dev        # run the application
```

The [quality contract](docs/quality-gates.md) defines file/function limits,
complexity, Go documentation and architecture checks, generated-code exclusions,
and how to reproduce shuffled failures. Pull requests run `task e2e:pr`; `main`
pushes and release tags run the complete `task e2e` matrix before an image is
built. `task fix` applies Go formatting/imports
and Biome fixes; apply Go modernization separately with `go fix ./...` and review
the diff. CI uses the same quality entrypoints; its ARM64-compatible `test:ci`
omits only Go's unsupported race runtime, while `main` and release tags retain
the complete E2E entrypoint.

### Automated dependency updates

See [Updating dependencies](docs/dependency-updates.md) for version pins, Renovate policy and checks for a combined update.

### Frontend components

The frontend uses the current shadcn Base UI registry. Files under
`frontend/src/components/ui` are generated vendor code: add or refresh a used
component only from `frontend/` with
`pnpm dlx shadcn@latest add <component>`. Do not edit those files directly;
apply product defaults through props, semantic theme tokens, or wrappers in
`frontend/src/components` and feature code.

The date picker currently composes `@daypicker/react` v10 in feature code with
generated Dialog, Popover, and Button components. This narrow exception avoids
an upstream shadcn Calendar strict-TypeScript incompatibility and should be
removed once the registry output compiles unchanged. See the
[Base UI migration specification](docs/specs/shadcn-base-ui.md).

Base UI is mounted with its CSP provider. The server generates a unique nonce
for every response and passes it through the HTML to Base UI's inline style
elements. Runtime style attributes used for popup positioning are allowed
separately; `style-src` includes that allowance as a WebKit fallback, while
`style-src-elem` remains nonce-restricted and `script-src` stays self-only.

Locally, `task e2e` downloads the official Vikunja 2.8.0 binary for Linux amd64 or
arm64, verifies its pinned SHA-256 digest and detached signature, and runs it
directly with a temporary PostgreSQL 19.0 container. Docker access from the
existing Dev Container is required. PostgreSQL shares its network namespace,
listens only on a random loopback port, and stores data in tmpfs. Every run
creates deterministic fixtures and a short-lived scoped token, then removes
its processes, database container and temporary data.

The Go harness in `tests/e2e/harness` owns process startup, signed downloads,
fixture API calls, demo history and resource measurements. Schedule definitions
live in `fixtures.json`; JavaScript is retained for Playwright and its direct
configuration tests.

Woodpecker runs the pinned official `vikunja/vikunja:2.8.0` image as a service
at `http://vikunja:3456`. Both CI browser steps set `E2E_VIKUNJA_SERVICE=1`:
the harness waits for readiness and registers a fresh user through the API,
without downloading or launching a binary. Woodpecker owns service shutdown
and workspace cleanup. See [CI setup](docs/woodpecker.md).

See [Test resource policy](docs/test-performance.md) for bounded unit workers,
cache-aware builds, browser diagnostics and repeatable RAM/time measurements.
Set `E2E_MEASURE=1` to report browser-process measurements without fixture/build
preparation; all browser scenarios and first-failure diagnostics remain enabled.

The discussion pagination scenario creates its 51 comments through the Vikunja
API. A private fixture marker and validated loopback/CI origin protect the
helper from targeting another instance. The two quote ancestors and final
comment are separated by server timestamp seconds so pagination is stable.
Setup stops on an API error without retrying mutations. The concurrent-write
contract test protects against the SQLite locking failure that prompted the
switch to PostgreSQL. Production writes are never automatically resubmitted.

Playwright uses its bundled browsers by default. To verify an upstream Chromium
runtime fix, set `E2E_CHROMIUM_EXECUTABLE` to an already-installed browser's
absolute path inside the Dev Container before running `task e2e`. This changes
only Chromium projects; WebKit and all test assertions remain unchanged. The
harness does not download an alternative browser or silently fall back to one.
Custom browser versions are not guaranteed compatible with Playwright; record
the exact version and full-suite results. See the
[Discussion verification record](docs/specs/task-discussion-verification.md)
for the ARM64 video-renderer issue and tested runtime.

### Preview the complete E2E app

Run this inside the Dev Container:

```sh
task demo
```

Open <http://localhost:4180>. The harness prints the path to a private, temporary
file containing the demo login token. Enter it in **Vikunja API token**.

The command builds the frontend and Go server, starts an isolated Vikunja 2.8.0
instance, creates deterministic fixtures and a scoped API token, and serves the
complete app. Stop it with `Ctrl-C`; its temporary database and files are then
removed.
Only demo mode adds randomized completed tasks across the last three weeks,
with varied priorities and on-time/late completions, so `/activity` has realistic
chart data. Each demo restart creates a fresh sample; automated E2E fixtures
remain deterministic. The public page still displays only its fixed 14-day window.

The Dev Container forwards port `4180`. If VS Code assigns a different local
port, restart the demo with that forwarded address. For example, when VS Code
uses local port `4181`, run:

```sh
task demo DEMO_ORIGIN=http://localhost:4181
```

`DEMO_PORT` controls the container listener; `DEMO_ORIGIN` controls the browser
origin accepted by the server. To use port `4190` on both sides, run
`task demo DEMO_PORT=4190` and forward local port `4190`.

Running only the frontend development server is not a complete preview: GraphQL
requests to `/graphql` return 404 because the Go API is not present.

## Container image

Build and smoke-test the same non-root image used for releases:

```sh
task image:smoke
```

The Go smoke harness creates an isolated TLS upstream and checks the production
container's health, embedded frontend and non-root user. Probes run inside the
containers; no host ports are published. Temporary containers and the network
are removed on completion.

For a WireGuard-only installation, bind the port to the server’s WireGuard IP.
Set `APP_ALLOWED_ORIGIN=http://10.77.0.20:8080` in the local env file for
this example, which uses the published personal-token release.

```sh
docker run --rm -p 10.77.0.20:8080:8080 --env-file .env ghcr.io/revotale/vikunja-better-ui:v4.0.0
```

The runtime image contains CA certificates and timezone data and runs as a
non-root user.

The Go process uses about 10 MiB RSS while idle in the development fixture, but
peak memory depends on Vikunja task payloads and concurrent requests. In a
memory-limited container, set Go's `GOMEMLIMIT` 5–10% below the container limit;
for example, use `GOMEMLIMIT=115MiB` with a 128 MiB limit. Go 1.26 handles
cgroup CPU limits automatically. See [the performance budget](docs/performance.md)
for reproducible benchmarks, measured allocations, and tuning constraints.

## CI and releases

Woodpecker runs the single [.woodpecker.yaml](.woodpecker.yaml) workflow on
pull-request updates, pushes to `main`, and `v*` release tags. Pull requests
run `gen:check`, `validate`, `test:ci`, and a compact Chromium/WebKit E2E
matrix. `main` runs the complete `task e2e` matrix and a no-push
multi-platform production-image build. Release tags repeat the complete
verification before their image build can publish.
GitHub Actions workflows are removed, so these runs do not consume GitHub
Actions minutes.

The workflow does not mark this repository trusted or request `privileged`
mode. Its CI agent must allow the exact pinned official Buildx plugin; see
[Woodpecker setup](docs/woodpecker.md).

After checks pass on `main`, Woodpecker's release plugin maintains a release PR;
merge it with a commit title starting exactly with `🎉 Release X.Y.Z` (for example,
`🎉 Release 2.11.0`). The default `Merge pull request ...` title does not trigger
tag creation. Its tag pipeline repeats the complete test
suite, publishes `ghcr.io/revotale/vikunja-better-ui` with that exact `vX.Y.Z`
tag and `latest` for `linux/amd64` and `linux/arm64`, then creates the GitHub
Release. GitHub generates the release summary from merged pull requests. Ordinary
main pushes do not publish an image. Build stages run natively and Go
cross-compiles; QEMU registration is not required. The protected `github_token`
secret is only available to the release/tag steps.

Enable the repository in Woodpecker and replace the old GitHub Actions required
status in branch protection with Woodpecker's reported status before merging.
See [Woodpecker setup](docs/woodpecker.md) for runner permissions, secret scopes,
timeouts, PR cancellation and the browser artifact-storage limitation.

See [AGENTS.md](AGENTS.md) for the repository rules and
[the MVP specification](docs/specs/mvp.md) for the complete product contract.

### Remote MCP

Set `APP_MCP_ENABLED=true` to expose `/mcp` on the Better UI origin. Use HTTPS
outside local development. The client must support Streamable HTTP with a manual
`Authorization: Bearer YOUR_VIKUNJA_API_TOKEN` request header. Create that token in
Vikunja Settings → MCP, with MCP access plus the route permissions needed for the
requested actions. Better UI never creates tokens or falls back to its app token.
Do not put tokens in URLs, tool arguments or task descriptions.

This follows native Vikunja's manual Bearer connection profile. Vikunja currently
[does not support MCP OAuth](https://vikunja.io/help/mcp/); its general OAuth login
is not an MCP authorization flow. Clients requiring OAuth cannot use this endpoint.

The endpoint exposes 23 typed tools: concept help, context, classified task lists,
task details, day agendas, recurring rhythm and activity; creation, explicit-field
editing, completion, skip, Undo, repair, relations, subtasks, labels and comments.
Calendar operations use the token owner's Vikunja timezone. For bots whose profile
timezone is empty, explicitly set `APP_MCP_FALLBACK_TIMEZONE=Europe/Kyiv` and
restart Better UI. One fallback applies to this deployment, not per client.
Bots are identified by native `bot_owner_id`, not a username prefix. Populated
profile values always win, including invalid values; ordinary users never use
the fallback. No timezone is inferred from the app account or host.

`get_context` returns effective `timezone`, `schedulingReady`, and `timezoneSource`:
`VIKUNJA` for a populated profile value, `BOT_FALLBACK` for the configured bot
fallback, or `UNAVAILABLE` for an empty timezone without an eligible fallback.
Missing or invalid effective timezones report `schedulingReady: false` and block
calendar operations. Activity, local mutation dates and recurrence use the same
effective timezone. Existing DST validation remains in force.

The fallback does not update Vikunja profiles, change Vikunja's own reminder
processing or bypass permissions: reading the caller profile still requires
`other:user`. New bots in Vikunja 2.7.1 receive the instance default timezone,
but existing bots can have an empty value. That version's bot-management API
cannot edit timezone and API tokens cannot change user settings. See
[ADR-010](docs/decisions/0010-semantic-api-and-mcp.md#clarification--bot-timezone-fallback-2026-11-10)
for upstream evidence. Unset the variable and restart to disable fallback without
changing stored tasks or profiles.
Tokens retain upstream rights on every request. Read-only tokens can discover
write tools but cannot execute their writes. Discovery is not a permissions grant.

Connect to `https://YOUR_BETTER_UI_HOST/mcp`. No cookies, app login, OAuth flow or
local process are needed. The SDK HTTP client is tested; individual desktop AI
clients and model decision accuracy are not certified. See the
[tool and permission reference](docs/specs/mcp-interface.md#implemented-surface).

Disabling the flag removes the endpoint without altering tasks already changed
by explicitly requested operations. See [the MCP contract](docs/specs/mcp-interface.md)
for date semantics, partial results, recovery boundaries and implementation status.

### Share tasks, comments and filtered pages

Use Share in the top bar to send the current page with its filters, period and
ordering. On a task detail page it shares that task's direct link. Comments have
Share next to Reply; Copy link remains in the comment menu. Supported devices open
their share sheet; other browsers copy the link or offer manual copying. Shared
links retain existing access requirements and do not publish private data.
See [Share links](docs/specs/share-links.md) for behavior and limitations.

## Voice messages

Use trusted HTTPS even over WireGuard. On touch devices and in the installed
app, tap **Enable microphone** when shown and allow access if prompted.
This step sends nothing. Hold the microphone until **Recording…** appears,
speak and release to send in a discussion or insert audio into a task
description. Playback works with or without transcription.

For LocalAI, set `APP_TRANSCRIPTION_PROVIDER` in the Better UI service
environment. Use the address reachable from the Better UI container and
the transcription model installed on the provider.

```json
{"endpoint":"http://localai:8080/v1/audio/transcriptions","model":"whisper"}
```

For an authenticated provider, use an HTTPS endpoint and set the
`secret` field to its Bearer token in protected deployment configuration.
Replace the previous `APP_TRANSCRIPTION_PROVIDERS` array with this
single object and recreate the Better UI service. An instance without the
variable still records and plays audio. See the
[recording and retry behavior](docs/specs/voice-messages.md).
