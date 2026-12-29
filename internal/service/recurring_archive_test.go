package service

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

// archiveClient keeps the upstream state after a lost response, including the links
// that were actually saved. Repairs exercise the same state as the first request.
type archiveClient struct {
	recurringClientStub

	live, snapshot  vikunja.Task
	now             time.Time
	related         []vikunja.RelatedTask
	copied          []vikunja.RelatedTask
	doneWrites      []int64
	failAt          int
	loseResponse    bool
	wroteBeforeDone bool
	onRenew         func()
	calls           int
}

func archiveFixture() (*archiveClient, *CapabilityManager) {
	now := time.Date(2026, time.December, 27, 22, 59, 31, 0, time.UTC)
	client := &archiveClient{
		now: now,
		live: vikunja.Task{
			ID: 9, ProjectID: 7, Title: "Warm up", DueDate: now.Add(-time.Hour),
			RepeatAfter: 86400, RepeatMode: vikunja.RepeatModeFromCompletion,
			Labels: []vikunja.Label{{ID: 4, Title: "health"}},
		},
	}
	client.labels = []vikunja.Label{
		{ID: 4, Title: "health"}, {ID: 6, Title: recurrenceHistoryLabel}, {ID: 8, Title: skippedLabel},
	}
	for id := int64(100); id < 123; id++ {
		client.related = append(client.related, vikunja.RelatedTask{ID: id, Done: id >= 102})
	}
	return client, NewCapabilityManager([]byte("01234567890123456789012345678901"), func() time.Time { return now })
}

func (c *archiveClient) Labels(ctx context.Context) ([]vikunja.Label, error) {
	c.calls++
	return c.labels, ctx.Err()
}

func (c *archiveClient) Task(ctx context.Context, id int64) (vikunja.Task, vikunja.ResponseMetadata, error) {
	c.calls++
	metadata := vikunja.ResponseMetadata{ETag: `"current"`}
	if id == c.live.ID {
		return c.live, metadata, ctx.Err()
	}
	if id == c.snapshot.ID && id != 0 {
		return c.snapshot, metadata, ctx.Err()
	}
	return vikunja.Task{}, metadata, vikunja.ErrRejectedResponse
}

func (c *archiveClient) PatchTaskChecked(
	ctx context.Context, id int64, patch vikunja.TaskPatch, check vikunja.TaskCheck,
) (vikunja.Task, error) {
	c.calls++
	if err := ctx.Err(); err != nil {
		return vikunja.Task{}, err
	}
	if id == c.live.ID && patch.DueDate != nil && check.DueDate != nil && check.DueDate.Equal(c.live.DueDate) {
		c.live.DueDate = *patch.DueDate
		return c.live, nil
	}
	if patch.Done == nil || !*patch.Done || check.Done == nil || *check.Done {
		return vikunja.Task{}, vikunja.ErrConditionFailed
	}
	c.doneWrites = append(c.doneWrites, id)
	if id == c.live.ID && check.DueDate != nil && c.live.DueDate.Equal(*check.DueDate) {
		c.live.DoneAt = c.now
		c.live.DueDate = c.now.Add(24 * time.Hour)
		if c.onRenew != nil {
			c.onRenew()
		}
		return c.live, nil
	}
	return c.finishSnapshot(id, check)
}

func (c *archiveClient) finishSnapshot(id int64, check vikunja.TaskCheck) (vikunja.Task, error) {
	if id != c.snapshot.ID || c.snapshot.Done || check.Description == nil ||
		*check.Description != c.snapshot.Description || check.Updated == nil || !c.snapshot.Updated.Equal(*check.Updated) ||
		check.ProjectID == nil || *check.ProjectID != c.snapshot.ProjectID || check.DueDate == nil ||
		!check.DueDate.Equal(c.snapshot.DueDate) {
		return vikunja.Task{}, vikunja.ErrConditionFailed
	}
	c.snapshot.Done, c.snapshot.DoneAt = true, c.now
	return c.snapshot, nil
}

func (c *archiveClient) TasksPage(ctx context.Context, query vikunja.TaskQuery) (vikunja.TaskPage, error) {
	c.calls++
	page := vikunja.TaskPage{Page: 1, PerPage: query.PerPage}
	if c.snapshot.ID > 0 && c.snapshot.Description == completionMetadata(query.Search) {
		page.Items, page.Total, page.TotalPages = []vikunja.Task{c.snapshot}, 1, 1
	}
	return page, ctx.Err()
}

func (c *archiveClient) CreateTaskHTML(
	ctx context.Context, project int64, input vikunja.TaskWrite,
) (vikunja.Task, error) {
	c.calls++
	c.createCalls++
	c.snapshot = vikunja.Task{
		ID: 12, ProjectID: project, Title: input.Title, Description: input.Description, DueDate: *input.DueDate,
	}
	return c.snapshot, ctx.Err()
}

func (c *archiveClient) AttachLabel(ctx context.Context, id, labelID int64) error {
	c.calls++
	for _, label := range c.labels {
		if id == c.snapshot.ID && label.ID == labelID && !hasLabelID(c.snapshot.Labels, labelID) {
			c.snapshot.Labels = append(c.snapshot.Labels, label)
			return ctx.Err()
		}
	}
	return vikunja.ErrRejectedResponse
}

func (c *archiveClient) TaskRelations(
	ctx context.Context, id int64,
) (map[vikunja.RelationKind][]vikunja.RelatedTask, error) {
	c.calls++
	items := c.related
	if id == c.snapshot.ID {
		items = c.copied
	}
	return map[vikunja.RelationKind][]vikunja.RelatedTask{vikunja.RelationRelated: items}, ctx.Err()
}

func (c *archiveClient) CreateTaskRelation(ctx context.Context, id, other int64, kind vikunja.RelationKind) error {
	c.calls++
	if !validSnapshot(c.snapshot) {
		c.wroteBeforeDone = true
	}
	if id != c.snapshot.ID || kind != vikunja.RelationRelated || len(c.copied) >= len(c.related) ||
		other != c.related[len(c.copied)].ID {
		return vikunja.ErrRejectedResponse
	}
	if len(c.copied)+1 == c.failAt {
		c.failAt = 0
		if c.loseResponse {
			c.copied = append(c.copied, c.related[len(c.copied)])
		}
		return context.DeadlineExceeded
	}
	c.copied = append(c.copied, c.related[len(c.copied)])
	return ctx.Err()
}

func TestSkipPersistsHistoryBeforeRelatedLinksAndRepairsOnlyMissingLinks(t *testing.T) {
	t.Parallel()
	for _, lost := range []bool{false, true} {
		client, manager := archiveFixture()
		client.failAt, client.loseResponse = 18, lost
		action := RecurringOccurrence{
			TaskID: client.live.ID, ExpectedDueAt: client.live.DueDate, Location: time.UTC, Outcome: CompletionOutcomeSkipped,
		}
		result, err := RecordRecurringOccurrence(t.Context(), client, manager, action)
		if err != nil || !result.RepairRequired || !errors.Is(result.RepairCause, context.DeadlineExceeded) {
			t.Fatalf("missing partial result: %v, %v", err, result.RepairCause)
		}
		want := 17
		if lost {
			want++
		}
		if client.wroteBeforeDone || !snapshotMatchesOutcome(client.snapshot, CompletionOutcomeSkipped) ||
			len(client.copied) != want || result.Snapshot.ID != client.snapshot.ID {
			t.Fatalf("after %d links, done=%v, history ID=%d", len(client.copied), client.snapshot.Done, result.Snapshot.ID)
		}
		_, err = RecordRecurringOccurrence(t.Context(), client, manager, action)
		if !errors.Is(err, ErrTaskStateChanged) {
			t.Fatalf("replayed skip: %v", err)
		}
		checkLinkRepair(t, client, result)
	}
}

func checkLinkRepair(t *testing.T, client *archiveClient, result RecurringCompletion) {
	t.Helper()
	for range 2 {
		fixed, repairErr := RepairRecurringSnapshot(t.Context(), client, result.RepairGrant)
		if repairErr != nil || fixed.Snapshot.ID != result.Snapshot.ID || !slices.Equal(client.copied, client.related) {
			t.Fatalf("repair: %v, snapshot %d, links %d", repairErr, fixed.Snapshot.ID, len(client.copied))
		}
	}
	if !slices.Equal(client.doneWrites, []int64{9, 12}) || client.createCalls != 1 {
		t.Fatalf("done patches %v, snapshots %d", client.doneWrites, client.createCalls)
	}
}

func BenchmarkSkipWithRelatedTasks(b *testing.B) {
	b.ReportAllocs()
	for b.Loop() {
		client, manager := archiveFixture()
		result, err := RecordRecurringOccurrence(b.Context(), client, manager, RecurringOccurrence{
			TaskID: client.live.ID, ExpectedDueAt: client.live.DueDate, Location: time.UTC, Outcome: CompletionOutcomeSkipped,
			FinishAfterDisconnect: true,
		})
		if err != nil || result.RepairRequired || len(client.copied) != 23 {
			b.Fatalf("skip with linked tasks failed: %v", err)
		}
	}
}

func TestBrowserDisconnectAfterRenewalFinishesHistory(t *testing.T) {
	t.Parallel()
	for _, outcome := range []CompletionOutcome{CompletionOutcomeSkipped, CompletionOutcomeCompleted} {
		client, manager := archiveFixture()
		ctx, cancel := context.WithCancel(t.Context())
		t.Cleanup(cancel)
		client.onRenew = cancel
		result, err := RecordRecurringOccurrence(ctx, client, manager, RecurringOccurrence{
			TaskID: client.live.ID, ExpectedDueAt: client.live.DueDate, Location: time.UTC,
			Outcome: outcome, FinishAfterDisconnect: true,
		})
		wantCalls := 37
		if outcome == CompletionOutcomeSkipped {
			wantCalls++
		}
		if client.calls != wantCalls {
			t.Fatalf("%s: %d upstream calls, expected %d", outcome, client.calls, wantCalls)
		}
		if err != nil || result.RepairRequired || !snapshotMatchesOutcome(client.snapshot, outcome) ||
			!slices.Equal(client.related, client.copied) || !slices.Equal(client.doneWrites, []int64{9, 12}) {
			t.Fatalf("%s after disconnect: %v, repair=%v, writes=%v", outcome, err, result.RepairCause, client.doneWrites)
		}
	}
}

func TestArchivePreservesEarlierDeadlinesAndBoundsDetachedWork(t *testing.T) {
	t.Parallel()
	parent, cancel := context.WithTimeout(t.Context(), 2*time.Second)
	defer cancel()
	expected, _ := parent.Deadline()
	ctx, release := archiveContext(parent)
	defer release()
	if deadline, ok := ctx.Deadline(); !ok || !deadline.Equal(expected) {
		t.Fatal("lost the earlier deadline")
	}
	bounded, stop := archiveContext(t.Context())
	defer stop()
	if deadline, ok := bounded.Deadline(); !ok || time.Until(deadline) > 30*time.Second {
		t.Fatal("missing archive timeout")
	}
}

func TestCancellationBeforeRenewalAndCancellableCaller(t *testing.T) {
	t.Parallel()
	for _, before := range []bool{true, false} {
		client, manager := archiveFixture()
		ctx, cancel := context.WithCancel(t.Context())
		t.Cleanup(cancel)
		expected := 1
		if before {
			cancel()
			expected = 0
		} else {
			client.onRenew = cancel
		}
		_, err := RecordRecurringOccurrence(ctx, client, manager, RecurringOccurrence{
			TaskID: client.live.ID, ExpectedDueAt: client.live.DueDate, Location: time.UTC,
			Outcome: CompletionOutcomeSkipped, FinishAfterDisconnect: before,
		})
		if !errors.Is(err, context.Canceled) || client.createCalls != 0 || len(client.doneWrites) != expected {
			t.Fatalf("cancellation before renewal=%t: %v, writes=%v", before, err, client.doneWrites)
		}
	}
}

func TestLinkRepairCannotRecreateOrChangeHistory(t *testing.T) {
	t.Parallel()
	for name, change := range map[string]func(*archiveClient){
		"deleted":         func(c *archiveClient) { c.snapshot = vikunja.Task{} },
		"moved":           func(c *archiveClient) { c.snapshot.ProjectID++ },
		"changed outcome": func(c *archiveClient) { c.snapshot.Labels = c.snapshot.Labels[:2] },
		"changed key":     func(c *archiveClient) { c.snapshot.Description = "other" },
		"reopened":        func(c *archiveClient) { c.snapshot.Done = false },
		"newer renewal":   func(c *archiveClient) { c.live.DoneAt = c.live.DoneAt.Add(time.Minute) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			client, manager := archiveFixture()
			client.failAt = 1
			result, err := RecordRecurringOccurrence(t.Context(), client, manager, RecurringOccurrence{
				TaskID: client.live.ID, ExpectedDueAt: client.live.DueDate, Location: time.UTC, Outcome: CompletionOutcomeSkipped,
			})
			if err != nil || !result.RepairRequired || result.RepairGrant.SnapshotID != client.snapshot.ID {
				t.Fatalf("no scoped repair: %v", err)
			}
			change(client)
			if _, err = RepairRecurringSnapshot(t.Context(), client, result.RepairGrant); err == nil ||
				len(client.copied) != 0 || len(client.doneWrites) != 2 || client.createCalls != 1 {
				t.Fatalf("unsafe repair: %v, writes=%v", err, client.doneWrites)
			}
		})
	}
}

func TestIncompleteSnapshotSearchCannotCreateAnotherEntry(t *testing.T) {
	t.Parallel()
	for _, page := range []vikunja.TaskPage{{Total: 2, TotalPages: 2}, {Total: 1, TotalPages: 1}} {
		client := &recurringClientStub{searchPage: page}
		_, _, err := findSnapshotCandidate(t.Context(), client, 7, "key")
		if !errors.Is(err, vikunja.ErrRejectedResponse) {
			t.Fatalf("unreliable snapshot search: %v", err)
		}
	}
}

func TestDateOnlyLinkRepairUsesFinalDueAndNoSecondRenewal(t *testing.T) {
	t.Parallel()
	client, manager := archiveFixture()
	dateOnly := vikunja.Label{ID: 10, Title: dateOnlyLabel}
	client.labels = append(client.labels, dateOnly)
	client.live.Labels = append(client.live.Labels, dateOnly)
	client.live.DueDate = time.Date(2026, time.December, 26, 23, 59, 59, 0, time.UTC)
	client.failAt = 18
	result, err := RecordRecurringOccurrence(t.Context(), client, manager, RecurringOccurrence{
		TaskID: client.live.ID, ExpectedDueAt: client.live.DueDate, Location: time.UTC, Outcome: CompletionOutcomeSkipped,
	})
	if err != nil || !result.RepairRequired || len(client.copied) != 17 || client.live.DueDate.Hour() != 23 ||
		client.live.DueDate.Minute() != 59 || client.live.DueDate.Second() != 59 {
		t.Fatalf("date normalization before link failure: %v, links %d, due %v", err, len(client.copied), client.live.DueDate)
	}
	checkLinkRepair(t, client, result)
}

func TestLinkRepairGrantSupportsMonthlyRenewalWithNoInterval(t *testing.T) {
	t.Parallel()
	client, manager := archiveFixture()
	grant := RecurringRepairGrant{TaskID: 9, ProjectID: 7, SnapshotID: 12, LiveETag: "live",
		Outcome: CompletionOutcomeSkipped, CompletionKey: "key", RenewedDoneAt: client.now,
		NativeDueAt: client.now.AddDate(0, 1, 0), RepeatMode: vikunja.RepeatModeMonthly}
	token, err := manager.IssueRecurringRepair("session", grant)
	if err != nil {
		t.Fatal(err)
	}
	got, err := manager.ParseRecurringRepair("session", token)
	if err != nil || got != grant {
		t.Fatalf("changed monthly repair scope: %v", err)
	}
	grant.RepeatMode = vikunja.RepeatModeFromCompletion
	if _, err = manager.IssueRecurringRepair("session", grant); err == nil {
		t.Fatal("accepted zero interval for daily renewal")
	}
}
