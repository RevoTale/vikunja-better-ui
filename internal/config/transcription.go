package config

import (
	"encoding/json"
	"errors"
	"net/url"
	"strings"
	"unicode"
)

// TranscriptionProvider is the instance's OpenAI-compatible speech endpoint.
type TranscriptionProvider struct {
	Endpoint string `json:"endpoint"`
	Model    string `json:"model"`
	Secret   string `json:"secret"`
}

func loadTranscription(configuration Config, lookup LookupFunc) (Config, error) {
	raw := required(lookup, "APP_TRANSCRIPTION_PROVIDER")
	if raw == "" {
		if required(lookup, "APP_TRANSCRIPTION_PROVIDERS") != "" {
			return Config{}, errors.New("replace APP_TRANSCRIPTION_PROVIDERS with a single APP_TRANSCRIPTION_PROVIDER object")
		}
		return configuration, nil
	}
	var provider TranscriptionProvider
	if err := json.Unmarshal([]byte(raw), &provider); err != nil || !validTranscriptionProvider(provider) {
		return Config{}, errors.New("APP_TRANSCRIPTION_PROVIDER must specify one valid transcription endpoint and model")
	}
	configuration.TranscriptionProvider = &provider
	return configuration, nil
}

func validTranscriptionProvider(provider TranscriptionProvider) bool {
	endpoint, err := url.Parse(provider.Endpoint)
	return err == nil && endpoint.Hostname() != "" && endpoint.User == nil &&
		endpoint.RawQuery == "" && !endpoint.ForceQuery && endpoint.Fragment == "" &&
		(endpoint.Scheme == httpsScheme || endpoint.Scheme == httpScheme && provider.Secret == "") &&
		strings.HasSuffix(endpoint.Path, "/v1/audio/transcriptions") &&
		strings.TrimSpace(provider.Model) != "" && len(provider.Model) <= 120 &&
		strings.IndexFunc(provider.Secret, unicode.IsControl) < 0
}
