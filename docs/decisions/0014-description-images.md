# 014. Images in task descriptions

Accepted 2026-11-29. The user wants to paste screenshots while writing a task
and when editing its description. This replaces the earlier discussion-only
upload workflow for images.

- Creation keeps selected files in browser memory until submission. Removing an
  image from the draft excludes it from upload. Closing the tab loses the draft.
- Create the task with its formatted text first. Once the task exists and any
  required metadata repair has finished, upload each image as a native Vikunja
  attachment and save its reference at the original position in the description.
- A failed upload leaves a link to the created task. Retry uses its ID and skips
  confirmed uploads. An uncertain response asks the user to check attachments.
- Inline and full editing upload to the existing task. Cancel discards the
  description edit. An uploaded file remains available as a task attachment.

See the [editor contract](../specs/inline-task-editing.md) and
[attachment contract](../specs/task-discussion-api.md).
