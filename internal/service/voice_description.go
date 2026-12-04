package service

import (
	"context"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

type voiceDescriptionWriter interface {
	PatchTaskChecked(context.Context, int64, vikunja.TaskPatch, vikunja.TaskCheck) (vikunja.Task, error)
}

// SaveVoiceDescription changes only the description and protects newer edits and completed tasks.
func SaveVoiceDescription(
	ctx context.Context, writer voiceDescriptionWriter, taskID int64, before, after string,
) error {
	active := false
	_, err := writer.PatchTaskChecked(ctx, taskID,
		vikunja.TaskPatch{Description: &after},
		vikunja.TaskCheck{Description: &before, Done: &active},
	)
	return err
}
