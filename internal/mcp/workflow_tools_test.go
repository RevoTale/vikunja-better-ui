package mcp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/service"
	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

func TestWorkflowToolsUseCallerAuthorizedContent(t *testing.T) {
	t.Parallel()
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tk_fixture" {
			t.Error("missing caller authorization")
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.Method + " " + r.URL.Path {
		case "POST /api/v2/mcp":
			w.WriteHeader(http.StatusAccepted)
		case "GET /api/v2/user":
			_, _ = w.Write([]byte(`{"id":1,"username":"test","settings":{"timezone":"UTC"}}`))
		case "GET /api/v2/labels":
			_, _ = w.Write([]byte(`{"items":[],"page":1,"per_page":1000,"total":0,"total_pages":0}`))
		case "GET /api/v2/tasks/2":
			_, _ = w.Write([]byte(`{"id":2,"title":"Example"}`))
		case "GET /api/v2/tasks/2/comments/3":
			_, _ = w.Write([]byte(`{"id":3,"task_id":2,"comment":"original","author":{"id":1}}`))
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	t.Cleanup(up.Close)
	handler := testHandler(t, up.URL)
	for _, tc := range []struct{ name, args, expected string }{
		{"get_comment", `{"taskId":2,"commentId":3}`, `"bodyHtml":"original"`},
		{"list_relation_candidates", `{"taskId":1,"search":"#2"}`, `"title":"Example"`},
		{"get_reuse_values", `{"job":true,"recurring":false}`, `"previous":null`},
		{"repair_task_references", `{"taskId":2,"targetIds":[5]}`, "select references still present"},
	} {
		response := callProtocol(handler, "tk_fixture",
			`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"`+tc.name+`","arguments":`+tc.args+`}}`)
		if !strings.Contains(response.Body.String(), tc.expected) {
			t.Errorf("%s: %s", tc.name, response.Body)
		}
	}
}

func TestPartialRecurrenceReturnsHistoryIDAndCallerScopedLinkRepair(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, time.December, 27, 10, 0, 0, 0, time.UTC)
	manager := service.NewCapabilityManager([]byte("01234567890123456789012345678901"), func() time.Time { return now })
	c := &caller{now: now, principal: "caller", capabilities: manager}
	live := vikunja.Task{ID: 9, ProjectID: 7, RepeatAfter: 86400, DueDate: now.Add(24 * time.Hour)}
	user := vikunja.User{Settings: vikunja.UserSettings{Timezone: "UTC"}}
	output := recurringResult(c, user, service.RecurringCompletion{
		LiveTask: live, Snapshot: vikunja.Task{ID: 12}, RepairRequired: true,
		RepairGrant: service.RecurringRepairGrant{
			TaskID: 9, ProjectID: 7, SnapshotID: 12, LiveETag: "live", CompletionKey: "key",
			Outcome: service.CompletionOutcomeSkipped, RenewedDoneAt: now,
			NativeDueAt: live.DueDate, RepeatAfter: live.RepeatAfter,
		},
	})
	if output.HistoryTaskID != 12 || output.Mutation.Status != statusRepair ||
		output.Mutation.RepairKind != repairRecurrence ||
		!strings.Contains(output.Mutation.Warning, "History saved") || output.UndoCapability != "" {
		t.Fatal("missing scoped link repair warning")
	}
	grant, err := manager.ParseRecurringRepair(c.principal, output.Mutation.RepairCapability)
	if err != nil || grant.SnapshotID != 12 {
		t.Fatalf("missing snapshot ID: %v", err)
	}
	if _, err = manager.ParseRecurringRepair("another", output.Mutation.RepairCapability); err == nil {
		t.Fatal("accepted another caller's grant")
	}
}
