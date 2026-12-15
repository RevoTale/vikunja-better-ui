package mcp

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/service"
	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

func TestAudioFileAndVoiceMessage(t *testing.T) {
	t.Parallel()
	var calls atomic.Int32
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		_, _ = w.Write([]byte(`{"text":"hello"}`))
	}))
	t.Cleanup(provider.Close)
	up := mediaFixture(t)
	address, err := url.Parse(up.URL)
	if err != nil {
		t.Fatal(err)
	}
	handler := NewHandler(Options{Upstream: address, Now: time.Now, Secret: []byte("fixture"),
		Transcriber: service.NewTranscriber(service.SpeechProvider{Endpoint: provider.URL, Model: "test"})})
	data := base64.StdEncoding.EncodeToString([]byte("RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00"))
	for _, tc := range []struct {
		voice    string
		count    int32
		expected string
	}{{"false", 0, `"attachmentId":7`}, {"true", 1, `"commentId":8`}} {
		response := callProtocol(handler, "tk_fixture",
			`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"upload_attachment","arguments":`+
				`{"taskId":1,"name":"voice.wav","mime":"audio/wav","base64":"`+data+`","voiceMessage":`+tc.voice+`}}}`)
		if calls.Load() != tc.count || !strings.Contains(response.Body.String(), tc.expected) {
			t.Fatalf("provider calls=%d result=%s", calls.Load(), response.Body)
		}
	}
	response := callProtocol(handler, "tk_fixture",
		`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"transcribe_voice",`+
			`"arguments":{"taskId":1,"attachmentId":7,"commentId":8}}}`)
	if !strings.Contains(response.Body.String(), `"text":"hello"`) || calls.Load() != 1 {
		t.Fatalf("transcript read: %s; calls=%d", response.Body, calls.Load())
	}
}

func mediaFixture(t *testing.T) *httptest.Server {
	t.Helper()
	saved := vikunja.TaskComment{ID: 8, TaskID: 1, Author: &vikunja.User{ID: 1}}
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tk_fixture" {
			t.Error("missing caller token")
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.Method + " " + r.URL.Path {
		case "POST /api/v2/mcp":
			w.WriteHeader(http.StatusAccepted)
		case "POST /api/v2/tasks/1/attachments":
			_, _ = w.Write([]byte(`{"success":[{"id":7,"task_id":1,"file":{"id":7,"name":"voice.wav","size":20}}]}`))
		case "POST /api/v2/tasks/1/comments", "PUT /api/v2/tasks/1/comments/8":
			var in vikunja.TaskCommentWrite
			if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
				t.Error(err)
			}
			saved.Comment = in.Comment
			if err := json.NewEncoder(w).Encode(saved); err != nil {
				t.Errorf("encode fixture: %v", err)
			}
		case "GET /api/v2/tasks/1/comments/8":
			if err := json.NewEncoder(w).Encode(saved); err != nil {
				t.Errorf("encode fixture: %v", err)
			}
		default:
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusBadRequest)
		}
	}))
	t.Cleanup(up.Close)
	return up
}
