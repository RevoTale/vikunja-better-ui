# Voice messages

## Requested on 2026-12-04

- The microphone belongs in task comments and replies, the creation form, and
  inline and full description editing. Use Telegram's documented microphone,
  hands-free recording, and pause/resume as interaction references.
- Keep the full audio available for playback, including material captured before
  an interruption. Reacquire the microphone while the recording page can still
  run. Keep a local recovery draft when server storage is unavailable and show
  the actual save state.
- Request transcription immediately on intentional release. Use the same provider
  contract for local and hosted services. Show the full transcript as an
  expandable quote below the player.

## Hold to record and release to send

Clarified on 2026-12-04. Holding the microphone starts recording. Releasing
it after speaking sends the voice message without a confirmation or playback
step. The release is an explicit send action, including for transcription.

- In discussion, release sends the voice message to the current task or reply.
  Any separately typed text stays in the composer.
- In task forms, release inserts the voice message into the description and
  starts transcription. Creating the task or saving its other fields still
  follows the form's own action.
- If the microphone disconnects or the browser interrupts the recording,
  recover and autosave the captured audio. Only an intentional send publishes
  a discussion message.

## Proposed storage and request flow

1. Checkpoint audio in browser storage during recording. A disconnected
   microphone ends the current segment. Reacquisition can start a new segment
   while the page can run. Test that recovered sound is playable before treating
   the draft as a valid attachment. A closed or suspended page can only recover
   previously checkpointed data.
2. For an existing task, finalize and try to upload the recording through the
   existing authenticated GraphQL attachment flow. Keep the local draft until
   upload is confirmed. Retain an existing attachment reference when retrying a
   failed comment or description write. For an uncertain upload, reconcile
   attachment metadata before sending the file again. The editor should indicate
   whether the recording is local or saved as a Vikunja attachment.
3. Before task creation there is no task ID for the upstream attachment route.
   Keep the audio and its transcript in the browser draft until creation
   succeeds, then attach the file and save both in the description. An
   interruption alone does not create a task or publish a comment.
4. On release, Go sends the audio to a configured OpenAI-compatible
   `POST /v1/audio/transcriptions` endpoint and reads its full text response.
   The provider supplies the model. Provider configuration and credentials stay
   on the server. Preserve audio when transcription fails and allow a retry.
5. Persist the attachment reference and the transcript in the corresponding
   Vikunja comment or description. Verify the HTML round trip through the
   supported Vikunja API before choosing its markup. Better UI renders the
   transcript as a collapsible quote linked to the recording.

## Evidence and acceptance

This is a proposed workflow. The existing
[attachment contract](task-discussion-api.md) handles
completed files for tasks with a known ID. It has no append operation. Production
microphone recovery and the transcript HTML round trip have yet to be verified.
Acceptance should cover disconnect and reconnect, tab suspension or closure,
upload ambiguity, release-to-send without confirmation, task creation without
an ID, and provider failure with the
original audio still playable.
