# 015. Voice messages and transcription recovery

Accepted 2026-12-04. The user wants to hold a microphone button, speak, and
release to send without a confirmation. The same interaction belongs in
discussion, replies and task descriptions.

- Release publishes a standalone voice comment, with the reply quote if
  applicable. Typed text stays in its own draft. In a task form, release inserts
  the recording and starts transcription. The form still saves the task.
- When a microphone disconnects, the open page tries to reacquire it. If that
  fails, the page saves captured audio as a native Vikunja attachment when a task
  exists. Browser checkpoints cover unavailable uploads and task creation before
  there is a task ID. An interruption alone never publishes a voice comment.
- Local and hosted providers use the same OpenAI-compatible transcription
  contract. The server selects configured endpoints and the user can choose one
  or keep the audio only.
- One immediate attempt is followed by up to three retries for transient
  failures. Preserve the recording and retry schedule so the same browser can
  resume after a provider or Better UI restart when the task is open again.
  For example, a rejected key leaves the audio playable and offers an explicit
  retry after the configuration is fixed.
- Vikunja stores the original attachment, and its comment or description text
  stores the reference and completed transcript. The browser stores pending
  retry state, scoped to the user and recording. The user asked for recovery
  from server restarts, which this covers with an active browser session.
  Background recovery with every browser closed remains an open design decision
  because it requires durable work and upstream authorization.

See the [voice-message specification](../specs/voice-messages.md).
