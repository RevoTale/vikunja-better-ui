package service

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"math"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"sync"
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
	Endpoint, Model, Secret string
}

// Transcription is the result of one provider request. Retry timing belongs to the caller.
type Transcription struct {
	Text, Message     string
	Retryable         bool
	RetryAfterSeconds int
}

// Transcriber forwards bounded audio and limits shared provider concurrency.
type Transcriber struct {
	provider   SpeechProvider
	revision   string
	client     *http.Client
	active     chan struct{}
	mu         sync.Mutex
	recordings map[[sha256.Size]byte]speechAttempt
}

// NewTranscriber creates the shared provider client. Redirects never receive audio or credentials.
func NewTranscriber(provider SpeechProvider) *Transcriber {
	fingerprint := sha256.Sum256([]byte(provider.Endpoint + "\x00" + provider.Model))
	return &Transcriber{
		provider:   provider,
		revision:   hex.EncodeToString(fingerprint[:16]),
		active:     make(chan struct{}, maxTranscriptionConcurrency),
		recordings: make(map[[sha256.Size]byte]speechAttempt),
		client: &http.Client{
			Timeout:       transcriptionTimeout,
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
}

// Revision identifies the destination and model without returning credentials or URLs.
func (transcriber *Transcriber) Revision() string {
	return transcriber.revision
}

// Transcribe validates the recording, then submits one bounded multipart request.
func (transcriber *Transcriber) Transcribe(
	ctx context.Context, providerID, name, declared string, size int64, source io.Reader,
) Transcription {
	if providerID != transcriber.revision {
		return Transcription{Message: "The transcription configuration changed. Refresh before retrying."}
	}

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
	audio := make([]byte, int(size))
	copy(audio, head)
	if _, err := io.ReadFull(source, audio[len(head):]); err != nil {
		return Transcription{Message: "The audio upload was incomplete."}
	}
	key := sha256.Sum256(audio)
	if prior, found := transcriber.claimRecording(key); found {
		return prior
	}
	result := transcriber.request(ctx, name, bytes.NewReader(audio))
	transcriber.finishRecording(key, result)
	return result
}

func (transcriber *Transcriber) request(
	ctx context.Context, name string, stream io.Reader,
) Transcription {
	reader, writer := io.Pipe()
	defer func() { _ = reader.Close() }()
	form := multipart.NewWriter(writer)
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, transcriber.provider.Endpoint, reader)
	if err != nil {
		return Transcription{Message: "The transcription endpoint is invalid."}
	}
	request.Header.Set("Content-Type", form.FormDataContentType())
	if transcriber.provider.Secret != "" {
		request.Header.Set("Authorization", "Bearer "+transcriber.provider.Secret)
	}
	go func() {
		_ = writer.CloseWithError(writeTranscriptionForm(form, transcriber.provider.Model, name, stream))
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
