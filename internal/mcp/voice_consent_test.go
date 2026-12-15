package mcp

import (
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

func TestVoiceRetryProviderConsent(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name, attributes, want string
		send                   bool
	}{
		{"endpoint changed", voiceProviderAttr("oldEndpoint"), "Better UI", false},
		{"model changed", voiceProviderAttr("oldModel"), "Better UI", false},
		{"legacy provider", voiceProviderAttr("old-name"), "Better UI", false},
		{"no original provider", voiceProviderAttr(""), "provider", false},
		{"ordinary audio", "", "voice comment", false},
		{"saved text", voiceProviderAttr("oldEndpoint") + ` data-voice-transcript="stored"`, "stored", false},
		{"saved empty text", voiceProviderAttr("oldModel") + ` data-voice-transcript=""`, `"text":""`, false},
		{"same provider", voiceProviderAttr("current"), `"text":"new"`, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var previousCalls, currentCalls atomic.Int32
			current := voiceTestEndpoint(t, &currentCalls)
			previous := voiceTestEndpoint(t, &previousCalls)
			transcriber := service.NewTranscriber(service.SpeechProvider{Endpoint: current, Model: "speech"})
			oldEndpoint := service.NewTranscriber(service.SpeechProvider{Endpoint: previous, Model: "speech"})
			oldModel := service.NewTranscriber(service.SpeechProvider{Endpoint: current, Model: "other"})
			attributes := strings.NewReplacer("oldEndpoint", oldEndpoint.Revision(),
				"oldModel", oldModel.Revision(), "current", transcriber.Revision()).Replace(tc.attributes)
			var reads, writes atomic.Int32
			address := voiceRetryUpstream(t, attributes, &reads, &writes)
			handler := NewHandler(Options{Upstream: address, Now: time.Now, Secret: []byte("fixture"),
				Transcriber: transcriber})
			response := callProtocol(handler, "tk_fixture",
				`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"transcribe_voice",`+
					`"arguments":{"taskId":1,"attachmentId":7,"commentId":8}}}`)
			var wantCalls int32
			if tc.send {
				wantCalls = 1
			}
			if reads.Load() != wantCalls || writes.Load() != wantCalls || currentCalls.Load() != wantCalls ||
				previousCalls.Load() != 0 || !strings.Contains(response.Body.String(), tc.want) {
				t.Fatalf("reads=%d writes=%d current calls=%d old calls=%d, response=%s",
					reads.Load(), writes.Load(), currentCalls.Load(), previousCalls.Load(), response.Body)
			}
		})
	}
}

func voiceProviderAttr(revision string) string {
	return `data-voice-provider="` + revision + `"`
}

func voiceTestEndpoint(t *testing.T, calls *atomic.Int32) string {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		calls.Add(1)
		_, _ = w.Write([]byte(`{"text":"new"}`))
	}))
	t.Cleanup(server.Close)
	return server.URL
}

func voiceRetryUpstream(t *testing.T, attributes string, reads, writes *atomic.Int32) *url.URL {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("Authorization") != "Bearer tk_fixture" {
			t.Error("missing caller token")
		}
		body := `<a href="http://` + r.Host + `/api/v1/tasks/1/attachments/7" ` + attributes + `>Voice</a>`
		comment := vikunja.TaskComment{ID: 8, TaskID: 1, Comment: body, Author: &vikunja.User{ID: 1}}
		switch r.Method + " " + r.URL.Path {
		case "POST /api/v2/mcp":
			w.WriteHeader(http.StatusAccepted)
		case "GET /api/v2/tasks/1/comments/8":
			if err := json.NewEncoder(w).Encode(comment); err != nil {
				t.Errorf("encode fixture: %v", err)
			}
		case "GET /api/v2/tasks/1/attachments/7":
			reads.Add(1)
			w.Header().Set("Content-Type", "audio/wav")
			_, _ = w.Write([]byte("RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00"))
		case "PUT /api/v2/tasks/1/comments/8":
			writes.Add(1)
			if err := json.NewEncoder(w).Encode(comment); err != nil {
				t.Errorf("encode fixture: %v", err)
			}
		default:
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusBadRequest)
		}
	}))
	t.Cleanup(server.Close)
	address, err := url.Parse(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	return address
}
