package config

import (
	"encoding/json"
	"errors"
	"net/url"
	"regexp"
	"strings"
)

// TranscriptionProvider configures a server-selected OpenAI-compatible endpoint.
type TranscriptionProvider struct {
	ID       string `json:"id"`
	Label    string `json:"label"`
	Endpoint string `json:"endpoint"`
	Model    string `json:"model"`
	TokenEnv string `json:"tokenEnv"`
	Token    string `json:"-"`
}

var transcriptionID = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$`)

func loadTranscription(configuration Config, lookup LookupFunc) (Config, error) {
	providers, err := parseTranscriptionProviders(lookup)
	if err != nil {
		return Config{}, err
	}
	configuration.TranscriptionProviders = providers
	return configuration, nil
}

func parseTranscriptionProviders(lookup LookupFunc) ([]TranscriptionProvider, error) {
	raw := required(lookup, "APP_TRANSCRIPTION_PROVIDERS")
	if raw == "" {
		return nil, nil
	}
	invalid := errors.New("APP_TRANSCRIPTION_PROVIDERS must contain up to eight valid, distinct providers")
	var providers []TranscriptionProvider
	if err := json.Unmarshal([]byte(raw), &providers); err != nil || len(providers) > 8 {
		return nil, invalid
	}
	seen := make(map[string]bool, len(providers))
	for index := range providers {
		provider := &providers[index]
		if !validTranscriptionProvider(*provider) || seen[provider.ID] {
			return nil, invalid
		}
		seen[provider.ID] = true
		if provider.TokenEnv != "" {
			provider.Token = required(lookup, provider.TokenEnv)
			if provider.Token == "" {
				return nil, errors.New("a configured transcription provider key is unavailable")
			}
		}
	}
	return providers, nil
}

func validTranscriptionProvider(provider TranscriptionProvider) bool {
	return transcriptionID.MatchString(provider.ID) &&
		provider.Label != "" && len(provider.Label) <= 80 &&
		provider.Model != "" && len(provider.Model) <= 120 &&
		(provider.TokenEnv == "" || strings.HasPrefix(provider.TokenEnv, "APP_TRANSCRIPTION_KEY_")) &&
		validTranscriptionEndpoint(provider.Endpoint, provider.TokenEnv != "")
}

func validTranscriptionEndpoint(value string, hasToken bool) bool {
	endpoint, err := url.Parse(value)
	return err == nil && endpoint.Hostname() != "" && endpoint.User == nil &&
		endpoint.RawQuery == "" && !endpoint.ForceQuery && endpoint.Fragment == "" &&
		(endpoint.Scheme == httpsScheme || endpoint.Scheme == httpScheme && !hasToken) &&
		strings.HasSuffix(endpoint.Path, "/v1/audio/transcriptions")
}
