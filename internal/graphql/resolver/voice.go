package resolver

import (
	"context"
	"mime"
	"net/http"
	"strings"

	"github.com/RevoTale/vikunja-better-ui/internal/graphql/model"
	"github.com/RevoTale/vikunja-better-ui/internal/service"
)

func (r *Resolver) transcribeAttachment(
	ctx context.Context, input model.TranscribeVoiceInput,
) (*model.VoiceTranscription, error) {
	if input.TaskID == nil || input.AttachmentID == nil || r.voiceAudio == nil {
		return nil, clientError("VALIDATION_FAILED", "Choose one recording source.")
	}
	task, taskErr := parsePositiveID(*input.TaskID)
	attachment, attachmentErr := parsePositiveID(*input.AttachmentID)
	if taskErr != nil || attachmentErr != nil {
		return nil, clientError("VALIDATION_FAILED", "The recording reference is invalid.")
	}
	response, err := r.voiceAudio.AttachmentContent(ctx, task, attachment, "")
	if err != nil {
		return nil, r.mediaError(err, false)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return nil, clientError("UPSTREAM_REJECTED", "The recording could not be read.")
	}
	_, params, _ := mime.ParseMediaType(response.Header.Get("Content-Disposition"))
	name := strings.TrimSpace(params["filename"])
	if name == "" {
		name = "voice.wav"
	}
	return voiceResult(r.transcriber.Transcribe(
		ctx, input.ProviderID, name, response.Header.Get("Content-Type"), response.ContentLength, response.Body,
	)), nil
}

func voiceResult(result service.Transcription) *model.VoiceTranscription {
	if result.Message == "" {
		return &model.VoiceTranscription{Text: &result.Text}
	}
	return &model.VoiceTranscription{
		Message: &result.Message, Retryable: result.Retryable, RetryAfterSeconds: result.RetryAfterSeconds,
	}
}
