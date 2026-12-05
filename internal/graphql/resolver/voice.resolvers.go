package resolver

import (
	"context"

	"github.com/RevoTale/vikunja-better-ui/internal/graphql/model"
	"github.com/RevoTale/vikunja-better-ui/internal/service"
)

// SaveVoiceDescription updates only the current description of an active task.
func (r *mutationResolver) SaveVoiceDescription(
	ctx context.Context, input model.SaveVoiceDescriptionInput,
) (bool, error) {
	if _, err := r.requireCSRF(ctx, input.CsrfToken); err != nil {
		return false, err
	}
	taskID, err := parsePositiveID(input.TaskID)
	if err != nil || r.tasks == nil {
		return false, clientError("VALIDATION_FAILED", "The task reference is invalid.")
	}
	err = service.SaveVoiceDescription(ctx, r.tasks, taskID, input.ExpectedDescription, input.Description)
	if err != nil {
		return false, editClientError(r.Resolver, err)
	}
	return true, nil
}

// TranscribeVoice runs one attempt using the instance provider.
func (r *mutationResolver) TranscribeVoice(
	ctx context.Context, input model.TranscribeVoiceInput,
) (*model.VoiceTranscription, error) {
	if _, err := r.requireCSRF(ctx, input.CsrfToken); err != nil {
		return nil, err
	}
	if r.transcriber == nil {
		return nil, clientError("VALIDATION_FAILED", "Transcription is unavailable.")
	}
	if input.ProviderID != r.transcriber.Revision() {
		return nil, clientError(
			"TRANSCRIPTION_CONFIGURATION_CHANGED", "Transcription configuration changed. Reload before retrying.",
		)
	}
	if input.File == nil {
		return r.transcribeAttachment(ctx, input)
	}
	if input.TaskID != nil || input.AttachmentID != nil {
		return nil, clientError("VALIDATION_FAILED", "Choose one recording source.")
	}
	file := input.File
	return voiceResult(r.transcriber.Transcribe(
		ctx, input.ProviderID, file.Filename, file.ContentType, file.Size, file.File,
	)), nil
}

// VoiceProvider returns the instance provider without exposing its destination or credentials.
func (r *queryResolver) VoiceProvider(ctx context.Context) (*model.VoiceProvider, error) {
	if _, err := requireSession(ctx); err != nil {
		return nil, err
	}
	if r.transcriber == nil {
		return nil, nil
	}
	return &model.VoiceProvider{ID: r.transcriber.Revision(), Label: "Transcription"}, nil
}

// VoiceProviders preserves the old query shape for cached clients.
func (r *queryResolver) VoiceProviders(ctx context.Context) ([]*model.VoiceProvider, error) {
	provider, err := r.VoiceProvider(ctx)
	if err != nil {
		return nil, err
	}
	if provider == nil {
		return []*model.VoiceProvider{}, nil
	}
	return []*model.VoiceProvider{provider}, nil
}
