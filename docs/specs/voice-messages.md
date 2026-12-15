# Voice messages

[ADR-015](../decisions/0015-voice-messages.md) records the accepted workflow.

## Record and save

- On touch devices and in standalone mode, tap **Enable microphone** when
  shown. Allow access if prompted. This tap opens and immediately stops
  a test stream. It never saves or sends audio. **Cancel request** ignores
  a late grant and stops its tracks. The browser owns the permission dialog.
- Hold the microphone until **Recording…** appears, speak and release to send.
  Letting go during startup cancels that attempt. Space provides the same gesture on
  the keyboard. Slide up to keep recording hands-free. Then pause or resume
  with the separate button, and press the square to send.
- In discussion, release creates a standalone voice comment or reply. Typed
  text stays in the composer. In a description, release inserts the playable
  recording. Save changes or create the task to publish the description.
- While recording, Better UI checkpoints PCM in browser IndexedDB. On a
  disconnected microphone the open page attempts to reacquire it. If recording
  must end, existing tasks receive a native audio attachment when Vikunja is
  reachable. The editor offers the recovered recording for explicit sending.
  Before task creation and when upload fails, recovery uses this browser.
  A closed or suspended page can only recover checkpoints already saved.
- The generated WAV plays through the existing authenticated attachment stream.
  Each recording is bounded by the existing 20 MiB attachment limit. Uncertain
  uploads can be reconciled by filename and size before another upload.

Browser recording needs a trusted HTTPS origin and microphone permission.
Localhost also works in supported browsers. Private WireGuard HTTP on an IP
address can still play saved attachments but browsers restrict its microphone.
Keep trusted HTTPS when switching to WireGuard. If access is blocked, check
the browser and device microphone permissions, then tap Enable microphone
again. If iOS still shows no prompt, fully close the Home Screen app and
reopen it. Better Vikunja cannot override a device restriction or force a
system prompt. See [installed app behavior](../pwa.md#microphone-access).

## Transcribe

Go sends multipart audio and the configured model to
`POST /v1/audio/transcriptions` with `response_format=json`. The provider
returns `200 OK` with a `text` field within the 25-second request budget.
Configure one endpoint with `APP_TRANSCRIPTION_PROVIDER` for the entire
instance. If it has a Bearer secret, it uses HTTPS. Without this environment
variable the microphone still records and saves audio.

OpenAI and LocalAI support this request and response contract. An HTTP
`202 Accepted` only acknowledges deferred processing. Callback delivery and
authentication depend on the provider. See [OpenAI transcription](https://developers.openai.com/api/reference/resources/audio/subresources/transcriptions/methods/create),
[LocalAI transcription](https://localai.io/docs/models/capabilities/audio/audio-to-text/),
[Deepgram callbacks](https://developers.deepgram.com/docs/callback), and
[HTTP 202](https://www.rfc-editor.org/rfc/rfc9110.html#name-202-accepted).

The first request starts on release. A transient failure can retry after
10, 30 and 90 seconds with up to 1.5 seconds of jitter and respect for a longer
`Retry-After`. The browser saves the attempt count and next time. When the
task is open and the browser reconnects, or when the same browser opens it
again after a restart, pending recordings can resume with the original file.
Errors such as invalid credentials, invalid audio and exhausted quota stop
automatic retries. After correcting the problem, Retry transcription reuses
the original attachment. Native audio playback remains available.

Vikunja stores the transcript as HTML metadata on the audio attachment link in
the task description or comment. Better UI shows its full text in an expandable
quote. Pending work resumes using the caller's current Vikunja session and the
browser that authorized the same provider configuration. After a change of
endpoint or model, use Retry transcription to approve using the new
configuration for a pending recording. An existing transcript is checked
before saving. Where Web Locks are available they serialize competing attempts
for a recording across tabs. An ambiguous provider response can still repeat
compute if the provider lacks idempotency support.

## Evidence

The [permission tests](../../frontend/e2e/voice-permission.spec.ts) cover a
completed touch tap with an active service worker, a simulated refusal,
a delayed grant, cancellation, revoked permission and a fresh hold to send.
WebKit automation does not reproduce the iOS Home Screen permission sheet.
On an iPhone, use an installation with microphone access set to Ask, launch
from the Home Screen, tap Enable microphone and allow access. Confirm that
this sends nothing. Hold until Recording, speak, release and check one
playable message. Repeat after declining access and allowing a fresh request.

The repository implements recording, attachment streaming, and browser-driven
retry. The focused Playwright scenario runs against Vikunja 2.8.0 with
synthetic microphone audio and a simulated transcription failure. It checks the
native attachment and transcript round trip across reload. The Go service test
verifies multipart audio and the provider's retry response. Physical microphone
and deployment acceptance are separate from those checks.

MCP upload accepts an explicit voiceMessage flag. A voice upload saves the
original, posts a playable comment and requests a transcript. An ordinary
audio upload stops after saving the attachment. Retry with the existing task,
comment and attachment IDs. A saved transcript is returned from the comment.
For pending audio, MCP compares the stored `data-voice-provider` revision
with the current endpoint and model before downloading the attachment.
An old or unrecognized revision requires a manual retry in Better UI.
An empty revision means the recording was saved without a provider.

Each running provider client admits three audio submissions at once. Matching
audio bytes share a SHA-256 key within the configured provider revision after
the caller supplies the bytes or obtains them with its own Vikunja rights.
An active key returns an in-progress response. Successful results may be
replayed for five minutes to cover concurrent clients finishing their saves.
Failures observe a cooldown. The bounded process-local registry is lost on
restart and each replica has its own registry.
