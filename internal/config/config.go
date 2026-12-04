// Package config parses and validates the application's environment configuration.
package config

import (
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	httpScheme                = "http"
	httpsScheme               = "https"
	minimumSessionSecretBytes = 32
)

// Environment selects production security requirements or isolated local operation.
type Environment string

// Supported application environments.
const (
	EnvironmentProduction  Environment = "production"
	EnvironmentDevelopment Environment = "development"
	EnvironmentTest        Environment = "test"
)

// LogLevel is a validated structured logging threshold.
type LogLevel string

// Supported logging thresholds, from most to least verbose.
const (
	LogLevelDebug LogLevel = "debug"
	LogLevelInfo  LogLevel = "info"
	LogLevelWarn  LogLevel = "warn"
	LogLevelError LogLevel = "error"
)

// Config contains validated server settings and backend-only credentials.
type Config struct {
	VikunjaURL                   *url.URL
	VikunjaPublicURL             *url.URL
	VikunjaAPIToken              string
	SessionSecret                []byte
	HTTPAddr                     string
	LogLevel                     LogLevel
	Environment                  Environment
	AllowedOrigin                *url.URL
	PublicURL                    *url.URL
	PublicActivityEnabled        bool
	PublicAllTimeActivityEnabled bool
	Use12HourTime                bool
	MCPEnabled                   bool
	MCPFallbackTimezone          string
	TranscriptionProviders       []TranscriptionProvider
}

// LookupFunc reads an environment variable without coupling validation to the process.
type LookupFunc func(string) (string, bool)

// Load validates configuration, returning safe errors that never include secret values.
func Load(lookup LookupFunc) (Config, error) {
	environment, err := parseEnvironment(valueOrDefault(lookup, "APP_ENV", string(EnvironmentProduction)))
	if err != nil {
		return Config{}, err
	}

	vikunjaURL, err := parseVikunjaURL(required(lookup, "APP_VIKUNJA_URL"))
	if err != nil {
		return Config{}, err
	}

	allowedOrigin, err := parseAllowedOrigin(lookup, environment)
	if err != nil {
		return Config{}, err
	}

	sessionSecret, err := parseSessionSecret(required(lookup, "APP_SESSION_SECRET"))
	if err != nil {
		return Config{}, err
	}

	logLevel, err := parseLogLevel(valueOrDefault(lookup, "APP_LOG_LEVEL", string(LogLevelInfo)))
	if err != nil {
		return Config{}, err
	}

	httpAddr := valueOrDefault(lookup, "APP_HTTP_ADDR", ":8080")
	if err := validateHTTPAddr(httpAddr); err != nil {
		return Config{}, err
	}

	configuration := Config{
		VikunjaURL:      vikunjaURL,
		VikunjaAPIToken: required(lookup, "APP_VIKUNJA_API_TOKEN"),
		SessionSecret:   sessionSecret,
		HTTPAddr:        httpAddr,
		LogLevel:        logLevel,
		Environment:     environment,
		AllowedOrigin:   allowedOrigin,
	}

	configuration.VikunjaPublicURL, err = parsePublicURL(lookup, environment, vikunjaURL)
	if err != nil {
		return Config{}, err
	}
	configuration.PublicURL, err = parseApplicationPublicURL(lookup, environment)
	if err != nil {
		return Config{}, err
	}
	if configuration.AllowedOrigin == nil {
		configuration.AllowedOrigin = configuration.PublicURL
	}
	if err := loadFeatureFlags(&configuration, lookup); err != nil {
		return Config{}, err
	}
	if (configuration.PublicActivityEnabled || configuration.PublicAllTimeActivityEnabled) &&
		configuration.VikunjaAPIToken == "" {
		return Config{}, errors.New("APP_VIKUNJA_API_TOKEN is required for anonymous activity")
	}

	return loadTranscription(configuration, lookup)
}

func parseApplicationPublicURL(lookup LookupFunc, environment Environment) (*url.URL, error) {
	value, ok := lookup("APP_PUBLIC_URL")
	if !ok || value == "" {
		return nil, nil
	}
	parsed, err := url.Parse(value)
	if err != nil || !parsed.IsAbs() || !validOriginHost(parsed) ||
		!isPublicOriginOnly(parsed) || strings.Contains(value, "#") {
		return nil, errors.New("APP_PUBLIC_URL must be an absolute HTTP(S) origin")
	}
	parsed.Path = ""
	normalizeOrigin(parsed)
	if parsed.Scheme == httpsScheme {
		return parsed, nil
	}
	if parsed.Scheme != httpScheme || environment != EnvironmentDevelopment || !isLoopbackHost(parsed.Hostname()) {
		return nil, errors.New("APP_PUBLIC_URL must use HTTPS except for loopback development")
	}
	return parsed, nil
}

func isPublicOriginOnly(parsed *url.URL) bool {
	return parsed.User == nil && (parsed.Path == "" || parsed.Path == "/") && parsed.RawPath == "" &&
		!parsed.ForceQuery && parsed.RawQuery == "" && parsed.Fragment == ""
}

func isLoopbackHost(host string) bool {
	if host == "localhost" {
		return true
	}
	address := net.ParseIP(host)
	return address != nil && address.IsLoopback()
}

func loadFeatureFlags(configuration *Config, lookup LookupFunc) error {
	var err error
	configuration.MCPFallbackTimezone, err = parseMCPFallbackTimezone(lookup)
	if err != nil {
		return err
	}
	configuration.MCPEnabled, err = parseBooleanFlag(lookup, "APP_MCP_ENABLED")
	if err != nil {
		return err
	}
	configuration.PublicActivityEnabled, err = parsePublicActivity(lookup)
	if err != nil {
		return err
	}
	configuration.PublicAllTimeActivityEnabled, err = parseBooleanFlag(lookup, "PUBLIC_ALL_TIME_ACTIVITY")
	if err != nil {
		return err
	}
	configuration.Use12HourTime, err = parseTimeFormat(lookup)
	return err
}

func parseMCPFallbackTimezone(lookup LookupFunc) (string, error) {
	zone := required(lookup, "APP_MCP_FALLBACK_TIMEZONE")
	if zone == "" {
		return "", nil
	}
	if _, err := time.LoadLocation(zone); err != nil || zone == "Local" {
		return "", errors.New("APP_MCP_FALLBACK_TIMEZONE must be a valid IANA timezone, such as Europe/Kyiv")
	}
	return zone, nil
}

func parseTimeFormat(lookup LookupFunc) (bool, error) {
	switch valueOrDefault(lookup, "APP_TIME_FORMAT", "24h") {
	case "24h":
		return false, nil
	case "12h":
		return true, nil
	default:
		return false, errors.New("APP_TIME_FORMAT must be 24h or 12h")
	}
}

func parsePublicActivity(lookup LookupFunc) (bool, error) {
	return parseBooleanFlag(lookup, "APP_PUBLIC_ACTIVITY_ENABLED")
}

func parseBooleanFlag(lookup LookupFunc, name string) (bool, error) {
	switch valueOrDefault(lookup, name, "false") {
	case "false":
		return false, nil
	case "true":
		return true, nil
	default:
		return false, fmt.Errorf("%s must be true or false", name)
	}
}

func parsePublicURL(lookup LookupFunc, environment Environment, fallback *url.URL) (*url.URL, error) {
	value := required(lookup, "APP_VIKUNJA_PUBLIC_URL")
	if value == "" {
		value = fallback.String()
	}
	parsed, err := parseVikunjaURL(value)
	if err != nil {
		return nil, errors.New(strings.ReplaceAll(err.Error(), "APP_VIKUNJA_URL", "APP_VIKUNJA_PUBLIC_URL"))
	}
	if environment == EnvironmentProduction && parsed.Scheme != httpsScheme {
		return nil, errors.New("APP_VIKUNJA_PUBLIC_URL must use HTTPS in production; set it explicitly for HTTP transport")
	}
	return parsed, nil
}

func required(lookup LookupFunc, name string) string {
	value, _ := lookup(name)
	return value
}

func valueOrDefault(lookup LookupFunc, name string, fallback string) string {
	value, ok := lookup(name)
	if !ok || value == "" {
		return fallback
	}
	return value
}

func parseEnvironment(value string) (Environment, error) {
	environment := Environment(value)
	switch environment {
	case EnvironmentProduction, EnvironmentDevelopment, EnvironmentTest:
		return environment, nil
	default:
		return "", errors.New("APP_ENV must be production, development, or test")
	}
}

func parseLogLevel(value string) (LogLevel, error) {
	level := LogLevel(value)
	switch level {
	case LogLevelDebug, LogLevelInfo, LogLevelWarn, LogLevelError:
		return level, nil
	default:
		return "", errors.New("APP_LOG_LEVEL must be debug, info, warn, or error")
	}
}

func parseVikunjaURL(value string) (*url.URL, error) {
	if value == "" {
		return nil, errors.New("APP_VIKUNJA_URL is required")
	}

	parsed, err := url.Parse(value)
	if err != nil || !parsed.IsAbs() || parsed.Host == "" {
		return nil, errors.New("APP_VIKUNJA_URL must be an absolute HTTP(S) URL")
	}
	if parsed.Scheme != httpScheme && parsed.Scheme != httpsScheme {
		return nil, errors.New("APP_VIKUNJA_URL must use HTTP or HTTPS")
	}
	if parsed.User != nil {
		return nil, errors.New("APP_VIKUNJA_URL must not contain user information")
	}
	if parsed.RawQuery != "" {
		return nil, errors.New("APP_VIKUNJA_URL must not contain a query")
	}
	if parsed.Fragment != "" {
		return nil, errors.New("APP_VIKUNJA_URL must not contain a fragment")
	}

	parsed.Path = strings.TrimRight(parsed.Path, "/")
	return parsed, nil
}

func parseAllowedOrigin(lookup LookupFunc, environment Environment) (*url.URL, error) {
	value, ok := lookup("APP_ALLOWED_ORIGIN")
	if (!ok || value == "") && environment == EnvironmentDevelopment {
		value = "http://localhost:5173"
	}
	if value == "" {
		return nil, nil
	}

	parsed, err := url.Parse(value)
	if err != nil || !parsed.IsAbs() || parsed.Host == "" {
		return nil, errors.New("APP_ALLOWED_ORIGIN must be an absolute HTTP(S) origin")
	}
	if parsed.Scheme != httpScheme && parsed.Scheme != httpsScheme {
		return nil, errors.New("APP_ALLOWED_ORIGIN must be an HTTP(S) origin")
	}
	if !isOriginOnly(parsed) || !validOriginHost(parsed) || parsed.ForceQuery || strings.Contains(value, "#") {
		return nil, errors.New("APP_ALLOWED_ORIGIN must contain only an origin")
	}
	normalizeOrigin(parsed)
	return parsed, nil
}

func normalizeOrigin(parsed *url.URL) {
	host := strings.ToLower(parsed.Hostname())
	if ip, err := netip.ParseAddr(host); err == nil && ip.Is6() {
		host = "[" + ip.String() + "]"
	}
	port := strings.TrimLeft(parsed.Port(), "0")
	defaultPort := (parsed.Scheme == httpScheme && port == "80") || (parsed.Scheme == httpsScheme && port == "443")
	if port != "" && !defaultPort {
		host += ":" + port
	}
	parsed.Host = host
}

func validOriginHost(parsed *url.URL) bool {
	if parsed.Hostname() == "" || strings.HasSuffix(parsed.Host, ":") {
		return false
	}
	if port := parsed.Port(); port != "" {
		value, err := strconv.ParseUint(port, 10, 16)
		return err == nil && value > 0
	}
	return true
}

func isOriginOnly(parsed *url.URL) bool {
	return parsed.User == nil && parsed.Path == "" && parsed.RawPath == "" &&
		parsed.RawQuery == "" && parsed.Fragment == ""
}

func parseSessionSecret(value string) ([]byte, error) {
	if value == "" {
		return nil, errors.New("APP_SESSION_SECRET is required")
	}

	decoded, err := base64.StdEncoding.DecodeString(value)
	if err != nil {
		return nil, errors.New("APP_SESSION_SECRET must be valid base64")
	}
	if len(decoded) < minimumSessionSecretBytes {
		return nil, errors.New("APP_SESSION_SECRET must decode to at least 32 bytes")
	}

	return decoded, nil
}

func validateHTTPAddr(value string) error {
	if _, _, err := net.SplitHostPort(value); err != nil {
		return fmt.Errorf("APP_HTTP_ADDR must be a valid listen address: %w", err)
	}
	return nil
}
