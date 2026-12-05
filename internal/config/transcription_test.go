package config

import (
	"strings"
	"testing"
)

func TestLoadOneTranscriptionProvider(t *testing.T) {
	t.Parallel()
	for _, sample := range []struct {
		name   string
		value  string
		legacy bool
		valid  bool
	}{
		{name: "off", valid: true},
		{name: "local", value: `{"endpoint":"http://localai:8080/v1/audio/transcriptions","model":"whisper"}`, valid: true},
		{
			name:  "hosted",
			value: `{"endpoint":"https://speech.example/v1/audio/transcriptions","model":"whisper","secret":"sample-key"}`,
			valid: true,
		},
		{name: "legacy", legacy: true},
		{name: "array", value: `[{"endpoint":"https://speech.example/v1/audio/transcriptions","model":"whisper"}]`},
		{
			name:  "plaintext key",
			value: `{"endpoint":"http://localai/v1/audio/transcriptions","model":"whisper","secret":"sample-key"}`,
		},
		{name: "callback protocol", value: `{"endpoint":"https://speech.example/callback","model":"whisper"}`},
	} {
		t.Run(sample.name, func(t *testing.T) {
			t.Parallel()
			environment := map[string]string{"APP_TRANSCRIPTION_PROVIDER": sample.value}
			if sample.legacy {
				environment["APP_TRANSCRIPTION_PROVIDERS"] = "[]"
			}
			config, err := loadTranscription(Config{}, func(name string) (string, bool) {
				value, exists := environment[name]
				return value, exists
			})
			if (err == nil) != sample.valid {
				t.Fatalf("configuration acceptance = %t, want %t", err == nil, sample.valid)
			}
			if err != nil && strings.Contains(err.Error(), "sample-key") {
				t.Fatal("configuration disclosed a secret")
			}
			if config.TranscriptionProvider != nil != (sample.valid && sample.value != "") {
				t.Fatal("unexpected provider presence")
			}
		})
	}
}
