package mcp

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func scheduleUpstream() *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/v2/mcp":
			w.WriteHeader(http.StatusAccepted)
		case "/api/v2/user":
			_, _ = w.Write([]byte(`{"id":1,"username":"fixture","settings":{"timezone":"UTC"}}`))
		case "/api/v2/projects":
			_, _ = w.Write([]byte(`{"items":[{"id":1,"title":"Work"}],"page":1,"per_page":1000,"total":1,"total_pages":1}`))
		case "/api/v2/tasks":
			_, _ = w.Write([]byte(`{"items":[{"id":7,"title":"Workout","project_id":1,"repeat_mode":2,
"repeat_after":172800,"start_date":"2026-11-09T09:00:00Z","end_date":"2026-11-09T10:00:00Z",
"due_date":"2026-11-09T10:30:00Z","labels":[{"id":5,"title":"vbu:job"}]}],
"page":1,"per_page":1000,"total":1,"total_pages":1}`))
		default:
			w.WriteHeader(http.StatusForbidden)
		}
	}))
}

func TestAgendaConditionalScheduleIsOptIn(t *testing.T) {
	t.Parallel()
	upstream := scheduleUpstream()
	defer upstream.Close()
	handler := testHandler(t, upstream.URL)
	for _, flag := range []string{"", `,"schedule":true`} {
		response := callProtocol(handler, "tk_fixture",
			`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_agenda",`+
				`"arguments":{"date":"2026-11-11"`+flag+`}}}`)
		var body struct {
			Result struct {
				Output agendaOutput `json:"structuredContent"`
			} `json:"result"`
		}
		if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		output := body.Result.Output
		items := output.Projections
		if !output.ProjectionsComplete || (flag == "" && len(items) != 0) {
			t.Fatalf("unexpected agenda status or default projections: %+v", output)
		}
		if flag != "" && (len(items) != 1 || !items[0].Conditional || items[0].StartAt == nil ||
			items[0].StartAt.Hour() != 10 || items[0].EndAt == nil || items[0].EndAt.Hour() != 11) {
			t.Fatalf("unexpected forecasts: %+v", items)
		}
	}
}

func TestAgendaReportsFailedSectionsInsteadOfEmptySuccess(t *testing.T) {
	t.Parallel()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/v2/mcp":
			w.WriteHeader(http.StatusAccepted)
		case "/api/v2/user":
			_, _ = w.Write([]byte(`{"id":1,"username":"fixture","settings":{"timezone":"UTC"}}`))
		case "/api/v2/projects":
			_, _ = w.Write([]byte(`{"items":[],"page":1,"per_page":1000,"total":0,"total_pages":0}`))
		default:
			w.WriteHeader(http.StatusForbidden)
		}
	}))
	defer upstream.Close()
	response := callProtocol(testHandler(t, upstream.URL), "tk_fixture",
		`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_agenda","arguments":{}}}`)
	var body struct {
		Result struct {
			StructuredContent agendaOutput `json:"structuredContent"`
		} `json:"result"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	output := body.Result.StructuredContent
	for _, section := range []agendaSection{output.Obligations, output.AvailableNow, output.Sessions} {
		if section.Complete || section.Issue == "" {
			t.Fatalf("failure masked as complete: %s", response.Body)
		}
	}
	if output.ProjectionsComplete || output.ProjectionsIssue == "" || output.OverlapsComplete {
		t.Fatalf("incomplete projections/overlaps masked: %s", response.Body)
	}
}
