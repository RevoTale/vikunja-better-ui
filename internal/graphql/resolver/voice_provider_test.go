package resolver

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/99designs/gqlgen/graphql"
	"github.com/RevoTale/vikunja-better-ui/internal/graphql/model"
	"github.com/RevoTale/vikunja-better-ui/internal/service"
)

func TestInstanceProviderRequiresFreshConfiguration(t *testing.T) {
	t.Parallel()
	speech := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer fixture-key" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		if _, err := io.Copy(io.Discard, r.Body); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		_, _ = io.WriteString(w, `{"text":"spoken text"}`)
	}))
	t.Cleanup(speech.Close)
	root, sessions, session, cookie := taskActionResolver(t, &taskActionClientStub{})
	resolver := &queryResolver{root}
	_, err := resolver.VoiceProvider(t.Context())
	assertErrorCode(t, err, "UNAUTHENTICATED")
	withTaskActionContext(t, sessions, session, cookie, func(ctx context.Context) {
		disabled, err := resolver.VoiceProvider(ctx)
		if err != nil || disabled != nil {
			t.Fatal("a missing provider should leave transcription disabled")
		}
		root.transcriber = service.NewTranscriber(service.SpeechProvider{
			Endpoint: speech.URL, Model: "fixture", Secret: "fixture-key",
		})
		provider, err := resolver.VoiceProvider(ctx)
		if err != nil || provider == nil || provider.ID != root.transcriber.Revision() {
			t.Fatal("expected one opaque provider identity")
		}
		audio := "RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00"
		input := model.TranscribeVoiceInput{
			CsrfToken: sessions.CSRFToken(session), ProviderID: "previous-id",
			File: &graphql.Upload{
				File: strings.NewReader(audio), Filename: "voice.wav", ContentType: "audio/wav", Size: int64(len(audio)),
			},
		}
		mutation := &mutationResolver{root}
		_, err = mutation.TranscribeVoice(ctx, input)
		assertErrorCode(t, err, "TRANSCRIPTION_CONFIGURATION_CHANGED")
		input.ProviderID = provider.ID
		result, err := mutation.TranscribeVoice(ctx, input)
		if err != nil || result == nil || result.Text == nil || *result.Text != "spoken text" {
			t.Fatalf("transcription was not returned: %v", err)
		}
	})
}
