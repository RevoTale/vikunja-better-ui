package service

import (
	"context"
	"fmt"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

type recurringCompletionClient interface {
	completionClient
	snapshotRelationClient
	TasksPage(context.Context, vikunja.TaskQuery) (vikunja.TaskPage, error)
	CreateTaskHTML(context.Context, int64, vikunja.TaskWrite) (vikunja.Task, error)
	markerClient
	AttachLabel(context.Context, int64, int64) error
}

// RecurringCompletion preserves the renewed task and any recoverable snapshot/normalization failure.
type RecurringCompletion struct {
	LiveTask       vikunja.Task
	Snapshot       vikunja.Task
	CompletionKey  string
	RepairRequired bool
	RepairCause    error
	RepairGrant    RecurringRepairGrant
}

// RecurringOccurrence identifies a single loaded instance and how to record it.
type RecurringOccurrence struct {
	TaskID        int64
	ExpectedDueAt time.Time
	Location      *time.Location
	Outcome       CompletionOutcome
	// Browser requests can finish an accepted renewal after a disconnect.
	// Cancellable clients (including MCP) leave this false.
	FinishAfterDisconnect bool
}

// RecordRecurringOccurrence renews the expected occurrence once and archives its outcome.
func RecordRecurringOccurrence(
	ctx context.Context,
	client recurringCompletionClient,
	capabilities *CapabilityManager,
	action RecurringOccurrence,
) (RecurringCompletion, error) {
	if action.Outcome != CompletionOutcomeCompleted && action.Outcome != CompletionOutcomeSkipped {
		return RecurringCompletion{}, ErrTaskKindMismatch
	}
	before, fixedTarget, err := prepareRecurringCompletion(
		ctx, client, capabilities, action.TaskID, action.ExpectedDueAt, action.Location,
	)
	if err != nil {
		return RecurringCompletion{}, err
	}
	if _, err := client.PatchTaskChecked(ctx, before.ID, vikunja.TaskPatch{Done: new(true)}, vikunja.TaskCheck{
		Done: new(false), DueDate: &before.DueDate,
		RepeatAfter: &before.RepeatAfter, RepeatMode: &before.RepeatMode,
	}); err != nil {
		return RecurringCompletion{}, taskPatchError(err)
	}
	if action.FinishAfterDisconnect {
		bounded, cancel := archiveContext(ctx)
		defer cancel()
		ctx = bounded
	}
	return archiveRenewal(ctx, client, capabilities, before, fixedTarget, action)
}

// Bound the remaining synchronous work even if the browser closes the connection.
// A shorter deadline supplied by the server still wins.
func archiveContext(ctx context.Context) (context.Context, context.CancelFunc) {
	const archiveTimeout = 30 * time.Second
	deadline := time.Now().Add(archiveTimeout)
	if parent, ok := ctx.Deadline(); ok && parent.Before(deadline) {
		deadline = parent
	}
	return context.WithDeadline(context.WithoutCancel(ctx), deadline)
}

func archiveRenewal(
	ctx context.Context, client recurringCompletionClient, capabilities *CapabilityManager,
	before vikunja.Task, fixedTarget time.Time, action RecurringOccurrence,
) (RecurringCompletion, error) {
	renewed, renewedMetadata, key, repairGrant, err := confirmRenewal(
		ctx, client, capabilities, before, fixedTarget, action.Outcome,
	)
	if err != nil {
		return RecurringCompletion{}, err
	}
	normalized, repairGrant, err := normalizeRecurringSchedule(
		ctx, client, before, renewed, renewedMetadata.ETag, fixedTarget, action.Location, repairGrant,
	)
	if err != nil {
		if repairGrant.TargetDueAt.IsZero() {
			return RecurringCompletion{}, fmt.Errorf("renewed schedule has no safe repair target: %w", err)
		}
		return RecurringCompletion{LiveTask: renewed, CompletionKey: key, RepairRequired: true,
			RepairCause: err, RepairGrant: repairGrant}, nil
	}
	normalized, err = normalizeRenewedDateOnly(ctx, client, normalized, renewedMetadata.ETag, action.Location)
	if err != nil {
		return RecurringCompletion{}, err
	}
	renewed, finalMetadata, err := client.Task(ctx, before.ID)
	if err != nil {
		return RecurringCompletion{}, fmt.Errorf("read final renewed task: %w", err)
	}
	if finalMetadata.ETag == "" || !renewed.DoneAt.Equal(repairGrant.RenewedDoneAt) ||
		!renewed.DueDate.Equal(normalized.DueDate) || renewed.Done || renewed.ProjectID != before.ProjectID ||
		renewed.RepeatAfter != before.RepeatAfter || renewed.RepeatMode != before.RepeatMode {
		return RecurringCompletion{}, ErrTaskStateChanged
	}
	if !normalized.DueDate.Equal(repairGrant.NativeDueAt) {
		repairGrant.TargetDueAt = normalized.DueDate
	}
	repairGrant.LiveETag = finalMetadata.ETag
	return completeRecurringSnapshot(ctx, client, before, renewed, key, repairGrant, action.Outcome)
}

func normalizeRecurringSchedule(
	ctx context.Context, client recurringCompletionClient, before, renewed vikunja.Task, etag string,
	fixedTarget time.Time, location *time.Location, grant RecurringRepairGrant,
) (vikunja.Task, RecurringRepairGrant, error) {
	switch {
	case hasLabel(before.Labels, recurringAvailabilityLabel):
		return normalizeRecurringAvailability(ctx, client, before, renewed, etag, fixedTarget, location, grant)
	case ClassifyTask(before).Kind == TaskKindJob:
		return normalizeRecurringJob(ctx, client, before, renewed, etag, location, grant)
	case !fixedTarget.IsZero():
		normalized, err := normalizeRenewedDue(ctx, client, renewed, etag, fixedTarget)
		return normalized, grant, err
	default:
		return renewed, grant, nil
	}
}

func normalizeRecurringJob(
	ctx context.Context,
	client recurringCompletionClient,
	before vikunja.Task,
	renewed vikunja.Task,
	etag string,
	location *time.Location,
	grant RecurringRepairGrant,
) (vikunja.Task, RecurringRepairGrant, error) {
	target, err := targetRecurringJobSchedule(before, renewed.DoneAt, location)
	if err != nil {
		return renewed, grant, err
	}
	grant.TargetStartAt = target.StartAt
	grant.TargetEndAt = target.EndAt
	grant.TargetDueAt = target.DueAt
	normalized, err := normalizeRenewedJobSchedule(ctx, client, renewed, etag, target)
	return normalized, grant, err
}

func prepareRecurringCompletion(
	ctx context.Context,
	client recurringCompletionClient,
	capabilities *CapabilityManager,
	taskID int64,
	expectedDueAt time.Time,
	location *time.Location,
) (vikunja.Task, time.Time, error) {
	task, metadata, err := client.Task(ctx, taskID)
	if err != nil {
		return vikunja.Task{}, time.Time{}, err
	}
	classification := ClassifyTask(task)
	if task.Done || metadata.ETag == "" || !classification.Recurring {
		return vikunja.Task{}, time.Time{}, ErrTaskKindMismatch
	}
	if expectedDueAt.IsZero() || !task.DueDate.Equal(expectedDueAt) {
		return vikunja.Task{}, time.Time{}, ErrTaskStateChanged
	}
	if hasLabel(task.Labels, recurringAvailabilityLabel) {
		if _, err := recurringAvailabilityDays(task, location); err != nil {
			return vikunja.Task{}, time.Time{}, err
		}
	}
	if !classification.FixedDueTime {
		return task, time.Time{}, nil
	}
	if classification.Kind == TaskKindJob {
		_, err := targetRecurringJobSchedule(task, capabilities.now(), location)
		return task, time.Time{}, err
	}
	fixedTarget, err := resolveCompletionDateDueTime(
		capabilities.now(), task.DueDate, task.RepeatAfter, location,
	)
	return task, fixedTarget, err
}

func confirmRenewal(
	ctx context.Context,
	client recurringCompletionClient,
	capabilities *CapabilityManager,
	before vikunja.Task,
	fixedTarget time.Time,
	outcome CompletionOutcome,
) (vikunja.Task, vikunja.ResponseMetadata, string, RecurringRepairGrant, error) {
	renewed, metadata, err := client.Task(ctx, before.ID)
	if err != nil {
		return vikunja.Task{}, vikunja.ResponseMetadata{}, "", RecurringRepairGrant{}, err
	}
	if err := verifyRenewal(before, renewed); err != nil {
		return vikunja.Task{}, vikunja.ResponseMetadata{}, "", RecurringRepairGrant{}, err
	}
	key := capabilities.CompletionKey(before.ID, renewed.DoneAt, before.DueDate)
	grant := RecurringRepairGrant{
		TaskID: before.ID, ProjectID: before.ProjectID, LiveETag: metadata.ETag, CompletionKey: key,
		Outcome: outcome, DueAt: before.DueDate, StartAt: before.StartDate, EndAt: before.EndDate,
		RenewedDoneAt: renewed.DoneAt,
		NativeStartAt: renewed.StartDate, NativeEndAt: renewed.EndDate,
		NativeDueAt: renewed.DueDate, TargetDueAt: fixedTarget,
		RepeatAfter: renewed.RepeatAfter, RepeatMode: renewed.RepeatMode,
	}
	return renewed, metadata, key, grant, nil
}

func completeRecurringSnapshot(
	ctx context.Context,
	client recurringCompletionClient,
	before vikunja.Task,
	renewed vikunja.Task,
	key string,
	repairGrant RecurringRepairGrant,
	outcome CompletionOutcome,
) (RecurringCompletion, error) {
	result := RecurringCompletion{LiveTask: renewed, CompletionKey: key, RepairGrant: repairGrant}
	snapshot, found, err := findSnapshot(ctx, client, before.ProjectID, key, outcome)
	if err == nil && !found {
		snapshot, err = createSnapshot(ctx, client, before, key, outcome)
	}
	if err == nil {
		// A slow or interrupted link copy must never leave finished work in Today.
		result.Snapshot = snapshot
		result.RepairGrant.SnapshotID = snapshot.ID
		err = copySnapshotRelations(ctx, client, before.ID, snapshot.ID)
	}
	result.RepairRequired = err != nil
	result.RepairCause = err
	return result, nil
}
