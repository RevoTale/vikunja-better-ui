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

## 2026-12-05. One provider per instance

- The user corrected the per-recording selector. The operator configures one
  provider for the entire instance. New recordings use it automatically. An
  instance with no provider still records and plays audio.
- Use one bounded HTTP request with the completed text in its JSON response.
  This works with OpenAI and LocalAI through the same endpoint contract.
  The local or hosted destination is selected by the operator.
- A webhook can complete long jobs after a browser closes. Providers use
  different job and callback contracts. Receiving results would require new
  durable correlation and authorization to write to Vikunja. Keep the HTTP
  response path and browser recovery for the current stateless deployment.
  Polling is a better first extension for slow providers with a status URL:
  it uses outbound access and can recover through a saved provider job ID.
- Replacing the destination or model invalidates automatic submission of
  recordings previously authorized for another configuration. For example,
  after moving from LocalAI to a hosted endpoint, retrying an old pending
  recording requires an explicit action in Better UI.

## 2026-12-09. Voice messages and audio files

The sender chooses whether an attachment is a voice message. For example, the
same WAV file can be a recording posted as a voice comment or a regular file
attached to the task. Only the voice action automatically uses the configured
provider. MCP carries this intent explicitly and acts under the caller token.
Repeated requests for identical audio must share provider work on the running
instance to avoid accidental bursts. The app retains its stateless deployment.

## 2026-12-10. Consent when MCP retries a recording

A retry must respect the provider configuration authorized for the recording.
For example, after changing the endpoint or model, MCP stops before reading
pending audio and directs the user to Better UI for approval. It can still
return text already saved on the voice link. The original revision lives in
the existing `data-voice-provider` attribute.

## 2026-12-15. Microphone access from the iPhone Home Screen

The user opens Better Vikunja from the iPhone Home Screen over trusted HTTPS.
The app reported a disabled microphone without a permission prompt. The user
also plans to access the app through WireGuard. Keep HTTPS inside the tunnel.

The previous control opened Web Audio and requested the microphone on pointer
down. Letting go during the prompt could stop the new stream immediately or
replace a permission error with a recording error. WebKit recognizes a completed
[touch gesture](https://webkit.org/blog/13862/the-user-activation-api/) and
[checks user interaction on retries](https://bugs.webkit.org/show_bug.cgi?id=203362).
The browser decides whether to show a prompt.

- Use a separate Enable microphone tap on touch devices and in standalone mode.
  Stop the permission stream immediately. A late grant after cancellation
  must also stop, with no stored audio, task attachment or comment.
- Start Web Audio after obtaining a fresh stream on hold. Show Recording only
  once the recorder is ready. Keep release-to-send for the active gesture.
  A lost gesture or background interruption must never send a comment.
- Keep denial, unavailable hardware, insecure transport and recorder startup
  failures distinguishable. A failure leaves an explicit retry.
- No new permissions are persisted by the application. No Vikunja fields,
  attachment rules or transcription consent change. See the
  [recording checks](../specs/voice-messages.md#evidence).
