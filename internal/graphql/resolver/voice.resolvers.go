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

// TranscribeVoice runs one attempt with the caller's chosen audio and configured provider.
func (r *mutationResolver) TranscribeVoice(
	ctx context.Context, input model.TranscribeVoiceInput,
) (*model.VoiceTranscription, error) {
	if _, err := r.requireCSRF(ctx, input.CsrfToken); err != nil {
		return nil, err
	}
	if r.transcriber == nil {
		return nil, clientError("VALIDATION_FAILED", "Transcription is unavailable.")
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

// VoiceProviders lists available providers without exposing server credentials.
func (r *queryResolver) VoiceProviders(ctx context.Context) ([]*model.VoiceProvider, error) {
	if _, err := requireSession(ctx); err != nil {
		return nil, err
	}
	items := []*model.VoiceProvider{}
	if r.transcriber != nil {
		for _, provider := range r.transcriber.Providers() {
			items = append(items, &model.VoiceProvider{ID: provider.ID, Label: provider.Label})
		}
	}
	return items, nil
}
