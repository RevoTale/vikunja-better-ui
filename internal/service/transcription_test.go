package service

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestTranscriberPreservesAudioAndUsesConfiguredModel(t *testing.T) {
	t.Parallel()
	audio := []byte("RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00")
	upstream := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if request.Header.Get("Authorization") != "Bearer testing" || request.Method != http.MethodPost {
			writer.WriteHeader(http.StatusUnauthorized)
			return
		}
		file, metadata, err := request.FormFile("file")
		if err != nil {
			writer.WriteHeader(http.StatusBadRequest)
			return
		}
		defer func() { _ = file.Close() }()
		uploaded, err := io.ReadAll(file)
		if err != nil || !bytes.Equal(uploaded, audio) || metadata.Filename != "voice.wav" ||
			request.FormValue("model") != "speech" || request.FormValue("response_format") != "json" {
			writer.WriteHeader(http.StatusBadRequest)
			return
		}
		_, _ = io.WriteString(writer, `{"text":"Привіт. Друге речення."}`)
	}))
	t.Cleanup(upstream.Close)
	client := NewTranscriber(SpeechProvider{Endpoint: upstream.URL, Model: "speech", Secret: "testing"})
	result := client.Transcribe(
		t.Context(), client.Revision(), "voice.wav", "audio/wav", int64(len(audio)), bytes.NewReader(audio),
	)
	wrongDestination := client.Transcribe(
		t.Context(), "previous-provider", "voice.wav", "audio/wav", int64(len(audio)), bytes.NewReader(audio),
	)
	if wrongDestination.Retryable || wrongDestination.Message == "" {
		t.Fatal("old provider identity was accepted")
	}
	if result != (Transcription{Text: "Привіт. Друге речення."}) {
		t.Fatalf("unexpected transcription: %+v", result)
	}
}

func TestTranscriptionRetryClassification(t *testing.T) {
	t.Parallel()
	for _, example := range []struct {
		name   string
		status int
		body   string
		retry  bool
	}{
		{"rate limit", http.StatusTooManyRequests, `{"error":{"code":"rate_limit"}}`, true},
		{"quota", http.StatusTooManyRequests, `{"error":{"code":"insufficient_quota"}}`, false},
		{"restart", http.StatusServiceUnavailable, "", true},
		{"credentials", http.StatusUnauthorized, "", false},
		{"unimplemented callback", http.StatusAccepted, `{"request_id":"job"}`, false},
	} {
		t.Run(example.name, func(t *testing.T) {
			t.Parallel()
			response := httptest.NewRecorder()
			response.Header().Set("Retry-After", "42")
			response.WriteHeader(example.status)
			_, _ = io.WriteString(response, example.body)
			upstream := response.Result()
			t.Cleanup(func() { _ = upstream.Body.Close() })
			result := transcriptionResponse(upstream)
			expectedDelay := 0
			if example.retry {
				expectedDelay = 42
			}
			if result.Retryable != example.retry || result.RetryAfterSeconds != expectedDelay {
				t.Fatalf("unexpected retry classification: %+v", result)
			}
		})
	}
}

func TestConcurrentDuplicateVoiceRequestsCallProviderOnce(t *testing.T) {
	t.Parallel()
	started := make(chan struct{}, 1)
	release := make(chan struct{})
	var calls atomic.Int32
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		select {
		case started <- struct{}{}:
		default:
		}
		<-release
		_, _ = io.WriteString(w, `{"text":"hello"}`)
	}))
	t.Cleanup(up.Close)
	tr := NewTranscriber(SpeechProvider{Endpoint: up.URL, Model: "test"})
	audio := []byte("RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00")
	request := func(name string) Transcription {
		return tr.Transcribe(t.Context(), tr.Revision(), name, "audio/wav", int64(len(audio)), bytes.NewReader(audio))
	}
	first := make(chan Transcription, 1)
	go func() { first <- request("message.wav") }()
	select {
	case <-started:
	case <-time.After(3 * time.Second):
		close(release)
		t.Fatal("provider request did not start")
	}
	var group sync.WaitGroup
	for range 16 {
		group.Go(func() {
			if result := request("another-name.wav"); !result.Retryable {
				t.Errorf("duplicate request: %+v", result)
			}
		})
	}
	group.Wait()
	close(release)
	if result := <-first; result.Text != "hello" {
		t.Fatalf("first request: %+v", result)
	}
	if replay := request("retry.wav"); replay.Text != "hello" || calls.Load() != 1 {
		t.Fatalf("replay=%+v provider calls=%d", replay, calls.Load())
	}
}
