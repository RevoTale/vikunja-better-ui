package service

import (
	"crypto/sha256"
	"time"
)

// Keep a bounded replay window, including failures so retries cannot flood a provider.
const maxSpeechAttempts = 128
const retrySeconds = 10
const replayWindow = 5 * time.Minute

type speechAttempt struct {
	result  Transcription
	expires time.Time
}

func (t *Transcriber) claimRecording(key [sha256.Size]byte) (Transcription, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	now := time.Now()
	for id, entry := range t.recordings {
		if !entry.expires.IsZero() && !entry.expires.After(now) {
			delete(t.recordings, id)
		}
	}
	if entry, ok := t.recordings[key]; ok {
		if entry.expires.IsZero() {
			return Transcription{Message: "Transcription is already in progress.", Retryable: true,
				RetryAfterSeconds: retrySeconds}, true
		}
		return entry.result, true
	}
	if len(t.recordings) >= maxSpeechAttempts {
		return Transcription{Message: "Transcription is busy.", Retryable: true, RetryAfterSeconds: retrySeconds}, true
	}
	t.recordings[key] = speechAttempt{}
	return Transcription{}, false
}

func (t *Transcriber) finishRecording(key [sha256.Size]byte, result Transcription) {
	t.mu.Lock()
	defer t.mu.Unlock()
	ttl := replayWindow
	if result.Retryable {
		ttl = time.Duration(max(retrySeconds, result.RetryAfterSeconds)) * time.Second
	}
	t.recordings[key] = speechAttempt{result: result, expires: time.Now().Add(ttl)}
}
