package mcp

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestCreationPermissionFailures(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name, project, message string
		posts                  int32
	}{
		{"read-only", `{"id":1,"max_permission":0}`, "read-only", 0},
		{"archived", `{"id":1,"is_archived":true}`, "archived", 0},
		{"unknown permission", `{"id":1}`, "tasks:create", 1},
		{"token scope", `{"id":1,"max_permission":1}`, "tasks:create", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var posts atomic.Int32
			up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				switch r.Method + " " + r.URL.Path {
				case "POST /api/v2/mcp":
					w.WriteHeader(http.StatusAccepted)
				case "GET /api/v2/user":
					_, _ = w.Write([]byte(`{"id":1,"username":"test","settings":{"timezone":"UTC"}}`))
				case "GET /api/v2/projects":
					_, _ = w.Write([]byte(`{"items":[` + tc.project + `],"page":1,"per_page":1000,"total":1,"total_pages":1}`))
				case "POST /api/v2/projects/1/tasks":
					posts.Add(1)
					w.WriteHeader(http.StatusForbidden)
				default:
					t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
				}
			}))
			t.Cleanup(up.Close)
			response := callProtocol(testHandler(t, up.URL), "tk_fixture",
				`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"create_one_time_task",`+
					`"arguments":{"projectId":1,"title":"Example"}}}`)
			if !strings.Contains(response.Body.String(), tc.message) || posts.Load() != tc.posts {
				t.Fatalf("posts=%d result=%s", posts.Load(), response.Body)
			}
		})
	}
}

func TestDetailWithRelationsUsesOneTaskRead(t *testing.T) {
	t.Parallel()
	var reads atomic.Int32
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/v2/mcp":
			w.WriteHeader(http.StatusAccepted)
		case "/api/v2/user":
			_, _ = w.Write([]byte(`{"id":1,"username":"test","settings":{"timezone":"UTC"}}`))
		case "/api/v2/tasks/1":
			reads.Add(1)
			_, _ = w.Write([]byte(`{"id":1,"title":"parent","related_tasks":{"subtask":[{"id":2,"title":"child"}]}}`))
		default:
			t.Errorf("unexpected route %s", r.URL.Path)
		}
	}))
	t.Cleanup(up.Close)
	response := callProtocol(testHandler(t, up.URL), "tk_fixture",
		`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_task",`+
			`"arguments":{"taskId":1,"includeRelations":true}}}`)
	if reads.Load() != 1 || !strings.Contains(response.Body.String(), `"title":"child"`) {
		t.Fatalf("reads=%d response=%s", reads.Load(), response.Body)
	}
}
