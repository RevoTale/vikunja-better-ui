package resolver

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/auth"
	"github.com/RevoTale/vikunja-better-ui/internal/graphql/model"
	"github.com/RevoTale/vikunja-better-ui/internal/service"
	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

func TestDeleteTaskRequiresCSRF(t *testing.T) {
	t.Parallel()

	root := New(Dependencies{})
	_, err := (&mutationResolver{root}).DeleteTask(context.Background(), model.DeleteTaskInput{
		CsrfToken: "invalid",
		TaskID:    "9",
	})
	assertErrorCode(t, err, "UNAUTHENTICATED")
}

func TestDeleteTaskDeletesAccessibleActiveTask(t *testing.T) {
	t.Parallel()

	client := &taskActionClientStub{task: vikunja.Task{ID: 9, ProjectID: 7, Title: "Active"}}
	root, sessions, session, cookie := taskActionResolver(t, client)

	withTaskActionContext(t, sessions, session, cookie, func(ctx context.Context) {
		payload, err := (&mutationResolver{root}).DeleteTask(ctx, model.DeleteTaskInput{
			CsrfToken: sessions.CSRFToken(session),
			TaskID:    "9",
		})
		if err != nil {
			t.Fatalf("DeleteTask() error = %v", err)
		}
		if payload.DeletedTaskID != "9" || client.deletedTaskID != 9 {
			t.Fatalf("DeleteTask() = %#v, deleted task ID = %d", payload, client.deletedTaskID)
		}
	})
}

func TestDeleteTaskMapsCompletedTaskToStableError(t *testing.T) {
	t.Parallel()

	client := &taskActionClientStub{task: vikunja.Task{ID: 9, ProjectID: 7, Title: "Done", Done: true}}
	root, sessions, session, cookie := taskActionResolver(t, client)

	withTaskActionContext(t, sessions, session, cookie, func(ctx context.Context) {
		_, err := (&mutationResolver{root}).DeleteTask(ctx, model.DeleteTaskInput{
			CsrfToken: sessions.CSRFToken(session),
			TaskID:    "9",
		})
		assertErrorCode(t, err, "TASK_NOT_ACTIVE")
		if client.deletedTaskID != 0 {
			t.Fatalf("deleted task ID = %d", client.deletedTaskID)
		}
	})
}

func TestSetRecurringKeepDueTimeEnablesEligibleSeries(t *testing.T) {
	t.Parallel()

	client := &taskActionClientStub{task: vikunja.Task{
		ID: 9, ProjectID: 7, Title: "Read",
		DueDate:     time.Date(2026, time.August, 16, 20, 0, 0, 0, time.UTC),
		RepeatAfter: 2 * 86400, RepeatMode: 2,
	}}
	root, sessions, session, cookie := taskActionResolver(t, client)

	withTaskActionContext(t, sessions, session, cookie, func(ctx context.Context) {
		payload, err := (&mutationResolver{root}).SetRecurringKeepDueTime(
			ctx,
			model.SetRecurringKeepDueTimeInput{
				CsrfToken: sessions.CSRFToken(session), TaskID: "9", Enabled: true,
			},
		)
		if err != nil {
			t.Fatalf("SetRecurringKeepDueTime() error = %v", err)
		}
		if payload.Task.RecurrenceRule == nil || !payload.Task.RecurrenceRule.KeepDueTime ||
			client.attachedLabel != 10 {
			t.Fatalf("SetRecurringKeepDueTime() = %#v, attached = %d", payload, client.attachedLabel)
		}
	})
}

func TestRecurringRepairStepsIncludeDueNormalizationFirst(t *testing.T) {
	t.Parallel()

	steps := recurringRepairSteps("SKIPPED", true, false)
	want := []model.RepairStep{
		model.RepairStepNormalizeDue,
		model.RepairStepCreateHistorySnapshot,
		model.RepairStepAttachRecurrenceHistory,
		model.RepairStepAttachSkipped,
	}
	if len(steps) != len(want) {
		t.Fatalf("recurringRepairSteps() = %#v", steps)
	}
	for index := range want {
		if steps[index] != want[index] {
			t.Fatalf("recurringRepairSteps() = %#v, want %#v", steps, want)
		}
	}
}

func TestConfirmedHistoryReportsOnlyLinkRepair(t *testing.T) {
	t.Parallel()
	root, _, session, _ := taskActionResolver(t, &taskActionClientStub{})
	root.capabilities = service.NewCapabilityManager([]byte("01234567890123456789012345678901"), root.now)
	live := vikunja.Task{ID: 9, ProjectID: 7, Title: "Run", RepeatAfter: 86400, DueDate: root.now().Add(24 * time.Hour)}
	result := service.RecurringCompletion{
		LiveTask: live, Snapshot: vikunja.Task{ID: 12}, RepairRequired: true,
		RepairGrant: service.RecurringRepairGrant{TaskID: 9, ProjectID: 7, SnapshotID: 12, LiveETag: "live",
			Outcome: service.CompletionOutcomeSkipped, CompletionKey: "key",
			RenewedDoneAt: root.now(), NativeDueAt: live.DueDate, RepeatAfter: live.RepeatAfter},
	}
	payload, err := root.recurringCompletionPayload(session,
		vikunja.User{Settings: vikunja.UserSettings{Timezone: "UTC"}}, []vikunja.Project{{ID: 7}}, result)
	if err != nil || payload.Status != model.CompletionStatusConfirmedRepairRequired || payload.RepairCapability == nil {
		t.Fatalf("expected recoverable link failure: %v", err)
	}
	if payload.CompletedTask != nil || payload.NextOccurrence.ID != "9" || len(payload.MissingMarkers) != 0 ||
		len(payload.RemainingRepairSteps) != 1 || payload.RemainingRepairSteps[0] != model.RepairStepCopyRelatedLinks {
		t.Fatal("confirmed history must not request new markers or a new snapshot")
	}
	grant, err := root.capabilities.ParseRecurringRepair(session.ID, *payload.RepairCapability)
	if err != nil || grant.SnapshotID != 12 {
		t.Fatalf("wrong link repair scope: %v", err)
	}
}

func withTaskActionContext(
	t *testing.T,
	sessions *auth.SessionManager,
	session auth.Session,
	cookies []*http.Cookie,
	action func(context.Context),
) {
	t.Helper()
	handler := auth.HTTPContext(sessions, testOrigin)(http.HandlerFunc(
		func(_ http.ResponseWriter, request *http.Request) {
			action(request.Context())
		},
	))
	request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "http://app.test/graphql", nil)
	request.Header.Set("X-Csrf-Token", sessions.CSRFToken(session))
	for _, cookie := range cookies {
		request.AddCookie(cookie)
	}
	handler.ServeHTTP(httptest.NewRecorder(), request)
}

func taskActionResolver(
	t *testing.T,
	client *taskActionClientStub,
) (*Resolver, *auth.SessionManager, auth.Session, []*http.Cookie) {
	t.Helper()

	now := time.Date(2026, time.August, 14, 12, 0, 0, 0, time.UTC)
	sessions, err := auth.NewSessionManager(
		[]byte("01234567890123456789012345678901"), "https://vikunja.test",
		func() time.Time { return now },
		bytes.NewReader([]byte("0123456789abcdef")),
	)
	if err != nil {
		t.Fatal(err)
	}
	token, session, err := sessions.Issue("tk_test", "http://app.test")
	if err != nil {
		t.Fatal(err)
	}
	reader := &resolverReaderStub{
		user:     vikunja.User{ID: 1, Username: "user", Settings: vikunja.UserSettings{Timezone: "UTC", DefaultProjectID: 7}},
		projects: []vikunja.Project{{ID: 7, Title: "Home"}},
	}
	root := New(Dependencies{
		Sessions: sessions, Users: reader, Projects: reader, Tasks: client,
		Now: func() time.Time { return now },
	})
	return root, sessions, session, loginCookies(token, session)
}

type taskActionClientStub struct {
	task          vikunja.Task
	deletedTaskID int64
	attachedLabel int64
}

func (client *taskActionClientStub) TasksPage(context.Context, vikunja.TaskQuery) (vikunja.TaskPage, error) {
	return vikunja.TaskPage{}, nil
}

func (client *taskActionClientStub) Task(context.Context, int64) (vikunja.Task, vikunja.ResponseMetadata, error) {
	return client.task, vikunja.ResponseMetadata{ETag: `"v1"`}, nil
}

func (client *taskActionClientStub) CreateTask(context.Context, int64, vikunja.TaskWrite) (vikunja.Task, error) {
	return vikunja.Task{}, nil
}

func (client *taskActionClientStub) CreateTaskHTML(context.Context, int64, vikunja.TaskWrite) (vikunja.Task, error) {
	return vikunja.Task{}, nil
}

func (client *taskActionClientStub) PatchTask(context.Context, int64, vikunja.TaskPatch, string) (vikunja.Task, error) {
	return vikunja.Task{}, nil
}

func (client *taskActionClientStub) PatchTaskChecked(
	context.Context,
	int64,
	vikunja.TaskPatch,
	vikunja.TaskCheck,
) (vikunja.Task, error) {
	return vikunja.Task{}, nil
}

func (client *taskActionClientStub) DeleteTask(_ context.Context, taskID int64) error {
	client.deletedTaskID = taskID
	return nil
}

func (client *taskActionClientStub) Labels(context.Context) ([]vikunja.Label, error) {
	return []vikunja.Label{{ID: 10, Title: "vbu:fixed-due-time"}}, nil
}

func (client *taskActionClientStub) CreateLabel(_ context.Context, input vikunja.LabelWrite) (vikunja.Label, error) {
	return vikunja.Label{ID: 10, Title: input.Title}, nil
}

func (client *taskActionClientStub) AttachLabel(_ context.Context, _ int64, labelID int64) error {
	client.attachedLabel = labelID
	client.task.Labels = append(client.task.Labels, vikunja.Label{ID: labelID, Title: "vbu:fixed-due-time"})
	return nil
}

func (client *taskActionClientStub) DetachLabel(context.Context, int64, int64) error {
	return nil
}
