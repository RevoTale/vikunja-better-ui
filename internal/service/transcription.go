package service

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"math"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	maxTranscriptionConcurrency   = 3
	transcriptionTimeout          = 25 * time.Second
	mediaSignatureBytes           = 512
	maxTranscriptionResponseBytes = 256 << 10
)

// SpeechProvider is an administrator-configured OpenAI-compatible API.
type SpeechProvider struct {
	ID, Label, Endpoint, Model, Token string
}

// Transcription is the result of one provider request. Retry timing belongs to the caller.
type Transcription struct {
	Text, Message     string
	Retryable         bool
	RetryAfterSeconds int
}

// Transcriber forwards bounded audio and limits shared provider concurrency.
type Transcriber struct {
	providers []SpeechProvider
	client    *http.Client
	active    chan struct{}
}

// NewTranscriber creates the shared provider client. Redirects never receive audio or credentials.
func NewTranscriber(providers []SpeechProvider) *Transcriber {
	return &Transcriber{
		providers: providers,
		active:    make(chan struct{}, maxTranscriptionConcurrency),
		client: &http.Client{
			Timeout:       transcriptionTimeout,
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
}

// Providers returns provider IDs and display labels without credentials or endpoints.
func (transcriber *Transcriber) Providers() []SpeechProvider {
	items := make([]SpeechProvider, 0, len(transcriber.providers))
	for _, provider := range transcriber.providers {
		items = append(items, SpeechProvider{ID: provider.ID, Label: provider.Label})
	}
	return items
}

// Transcribe validates the recording, then submits one bounded multipart request.
func (transcriber *Transcriber) Transcribe(
	ctx context.Context, providerID, name, declared string, size int64, source io.Reader,
) Transcription {
	for _, provider := range transcriber.providers {
		if provider.ID == providerID {
			return transcriber.send(ctx, provider, name, declared, size, source)
		}
	}
	return Transcription{Message: "The transcription provider is unavailable."}
}

func (transcriber *Transcriber) send(
	ctx context.Context, provider SpeechProvider, name, declared string, size int64, source io.Reader,
) Transcription {
	if size <= 0 || size > MaxMediaBytes || !validMediaFilename(name) || source == nil {
		return Transcription{Message: "Choose a supported audio file up to 20 MiB."}
	}
	select {
	case transcriber.active <- struct{}{}:
		defer func() { <-transcriber.active }()
	default:
		return Transcription{Message: "Transcription is busy.", Retryable: true}
	}

	head, err := io.ReadAll(io.LimitReader(source, min(size, mediaSignatureBytes)))
	mime := MediaContentType(head, AttachmentMediaType(declared, name))
	if err != nil || !strings.HasPrefix(mime, "audio/") && mime != oggMediaType {
		return Transcription{Message: "This recording format is unsupported."}
	}
	stream := io.MultiReader(bytes.NewReader(head), io.LimitReader(source, size-int64(len(head))))
	return transcriber.request(ctx, provider, name, stream)
}

func (transcriber *Transcriber) request(
	ctx context.Context, provider SpeechProvider, name string, stream io.Reader,
) Transcription {
	reader, writer := io.Pipe()
	defer func() { _ = reader.Close() }()
	form := multipart.NewWriter(writer)
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, provider.Endpoint, reader)
	if err != nil {
		return Transcription{Message: "The transcription endpoint is invalid."}
	}
	request.Header.Set("Content-Type", form.FormDataContentType())
	if provider.Token != "" {
		request.Header.Set("Authorization", "Bearer "+provider.Token)
	}
	go func() {
		_ = writer.CloseWithError(writeTranscriptionForm(form, provider.Model, name, stream))
	}()
	response, err := transcriber.client.Do(request)
	if err != nil {
		return Transcription{Message: "The transcription provider could not be reached.", Retryable: ctx.Err() == nil}
	}
	defer func() { _ = response.Body.Close() }()
	return transcriptionResponse(response)
}

func writeTranscriptionForm(form *multipart.Writer, model, name string, stream io.Reader) error {
	if err := form.WriteField("model", model); err != nil {
		return err
	}
	if err := form.WriteField("response_format", "json"); err != nil {
		return err
	}
	file, err := form.CreateFormFile("file", name)
	if err != nil {
		return err
	}
	if _, err := io.Copy(file, stream); err != nil {
		return err
	}
	return form.Close()
}

func transcriptionResponse(response *http.Response) Transcription {
	var result struct {
		Text  *string `json:"text"`
		Error struct {
			Code string `json:"code"`
		} `json:"error"`
	}
	err := json.NewDecoder(io.LimitReader(response.Body, maxTranscriptionResponseBytes)).Decode(&result)
	if response.StatusCode == http.StatusOK && err == nil && result.Text != nil {
		return Transcription{Text: *result.Text}
	}
	if response.StatusCode == http.StatusTooManyRequests &&
		(result.Error.Code == "insufficient_quota" || result.Error.Code == "credit_balance_exhausted") {
		return Transcription{Message: "The provider's transcription quota is exhausted."}
	}
	if response.StatusCode == http.StatusTooManyRequests || response.StatusCode >= 500 {
		return Transcription{
			Message: "The transcription provider is temporarily unavailable.", Retryable: true,
			RetryAfterSeconds: retryAfter(response.Header.Get("Retry-After"), time.Now()),
		}
	}
	return Transcription{Message: "The provider rejected this recording or returned an invalid response."}
}

func retryAfter(value string, now time.Time) int {
	if seconds, err := strconv.Atoi(value); err == nil {
		return min(max(seconds, 0), math.MaxInt32)
	}
	if at, err := http.ParseTime(value); err == nil {
		return min(max(int(math.Ceil(at.Sub(now).Seconds())), 0), math.MaxInt32)
	}
	return 0
}
