# Inline task editing

The task page is also an editor. Active tasks expose title and description editing
in place, and property controls beside their displayed values. Completed history
remains read-only. Timezone and Overdue are derived values, not arbitrary statuses.

## Interaction contract

- Click the title or the description's Edit action to start editing in the same
  position. Preserve title typography and the description's rich-text styles.
- Title: Enter saves, Escape cancels. Description: explicit Save/Cancel; entering
  a newline never submits. No save on blur or background replacement of a draft.
- Priority, project, labels, type/recurrence and dates open compact Base UI popovers.
  Save confirms the change; Cancel or dismissal discards that field's draft.
- Empty labels and dates remain editable. Dates use the Vikunja timezone and the
  existing date/time controls. Job/type controls include the whole schedule because
  those fields must remain valid together.
- Completion uses the existing workflow, including renewal and Undo
  rules. Completed/skipped history cannot be reopened through inline editing.

## Task workspace UX

Complete is the visible primary action, not a hidden status-picker action. It
completes a task or, explicitly, one recurring occurrence. Keep existing Undo
rules. Derived status stays readable in Properties, not a pretend editable field.
Edit and Skip remain visible; Extended and Delete live in the keyboard-accessible
more menu. Delete still navigates to its confirmation page.
Complete, Skip, Undo and repair share the inline editor's action lock, so slow
requests cannot overlap another transition or overwrite an active field draft.

The title edits in place with a pencil affordance. Description has a visible Edit
action and selectable, readable-width content: no invisible edit overlay
intercepts selecting text or clicking links. Explicit Save/Cancel and matching
rich formatting remain. On desktop Properties occupies a separate side column;
on phones content comes first, then Properties, Relationships and Discussion. Group schedule
fields separately, preserve editable empty values and match the loading skeleton.

The full editor keeps **Back to task** above its heading while loading.
Once loaded, **Cancel** sits with **Save changes**, directly below it on a
phone. Both exit links return to the task without applying the draft and
preserve the original list destination. [New task and full Edit](task-planning-ui-proposal.md)
use the same section headings and outlined task labels.

The separate Discussion page remains reachable from the Discussion heading.
Recurring tasks explain that discussion belongs to the whole series. Completed
details explain read-only fields without disabling the discussion itself.
- Only one inline editor is active. Prevent duplicate requests. Preserve the
  snapshot version and untouched fields; conflicts/uncertain saves keep the draft
  and require an explicit reload before another submission.
- Preserve exact description HTML until edited. Unsupported content remains
  viewable and directs users to native Vikunja instead of silently losing it.
- Use existing GraphQL mutations/session/CSRF protection; no new persistence,
  dependencies or incompatible API changes.

## Implementation and verification

Keep shared save handling, field controls and content editing in separate task
feature modules. Reuse application wrappers; generated shadcn remains untouched.
Implement save snapshot tests first, then title/description and property editors,
then real-browser tests for keyboard, formatting, cancellation, conflict and
mobile overflow. Run focused tests, `task gen:check`, `task validate`, `task test`
and `task e2e` through the running Dev Container after the final changes.

## Description images

The creation form, full edit form and inline editor accept pasted screenshots,
dropped images and files chosen from disk. The editor shows the image at the
insertion point. Save is unavailable while an existing task upload is pending.
Creation stages files until the task has an ID. See [ADR-014](../decisions/0014-description-images.md)
for cancellation and retry behavior.

## Long relationship lists

Apply the [loading decision](../decisions/0005-fresh-task-loading.md#long-relationship-lists--2026-12-22)
independently to **Subtasks** and **Related tasks**. Leave parent links and
groups of five or fewer in their original order. For a longer group, show the
first five open tasks and fill unused slots with completed tasks. Keep the API
order within each status. Progress counts and exclusions for linking use the
whole group.

**Show N more** counts the hidden rows. It opens the full group in a scrollable
dialog. **All**, **Open** and **Done** combine with a case-insensitive title
search or exact ID. A leading `#` before a number restricts matching to that ID.
Opening the dialog, searching and filtering make no additional requests.
Preserve task links and return navigation. Read-only viewers can browse.
Show IDs in the dialog, in long previews and in any group with duplicate
titles, even after it shrinks to five. Editing permissions still apply. The
unlink confirmation shows the target ID and focuses **Cancel**. A history
snapshot can appear as a related task, but the service rejects changes to
its links.

After an unlink, keep the current search and update the preview. If the
follow-up read fails, show the saved result and a read-only retry inside the
dialog. A later successful read, including after creating a child, replaces
that result and clears the warning. Closing returns focus to the trigger,
or the section heading if all remaining links now fit. Browser checks live in
[relationship-lists.spec.ts](../../frontend/e2e/relationship-lists.spec.ts).
