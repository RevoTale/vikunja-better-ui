// Package service implements task workflows and stateless, session-bound recovery.
package service

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

const (
	capabilityVersion      = 1
	undoLifetime           = 30 * time.Second
	repairLifetime         = 15 * time.Minute
	undoPurpose            = "undo"
	markerRepairPurpose    = "marker-repair"
	recurringRepairPurpose = "recurring-repair"
)

// Capability validation errors distinguish invalid grants from expired grants.
var (
	ErrInvalidCapability = errors.New("invalid capability")
	ErrExpiredCapability = errors.New("expired capability")
)

// UndoGrant binds reopening to one task's confirmed completion state.
type UndoGrant struct {
	TaskID int64
	Kind   TaskKind
	DoneAt time.Time
	ETag   string
}

// MarkerRepairGrant authorizes missing marker associations on an unchanged task.
type MarkerRepairGrant struct {
	TaskID       int64
	MarkerTitles []string
	ETag         string
}

// RecurringRepairGrant binds snapshot recovery to an occurrence and its renewed schedule.
type RecurringRepairGrant struct {
	TaskID int64
	// SnapshotID binds link-only repair to an already confirmed history entry.
	SnapshotID    int64
	ProjectID     int64
	LiveETag      string
	CompletionKey string
	Outcome       CompletionOutcome
	DueAt         time.Time
	StartAt       time.Time
	EndAt         time.Time
	RenewedDoneAt time.Time
	NativeStartAt time.Time
	NativeEndAt   time.Time
	NativeDueAt   time.Time
	TargetStartAt time.Time
	TargetEndAt   time.Time
	TargetDueAt   time.Time
	RepeatAfter   int64
	RepeatMode    int
}

// CapabilityManager issues expiring signed or encrypted grants without persistence.
type CapabilityManager struct {
	secret []byte
	now    func() time.Time
}

// NewCapabilityManager copies the secret and uses the supplied clock for expiry checks.
func NewCapabilityManager(secret []byte, now func() time.Time) *CapabilityManager {
	return &CapabilityManager{secret: append([]byte(nil), secret...), now: now}
}

// CompletionKey identifies one completion deterministically for snapshot reconciliation.
func (manager *CapabilityManager) CompletionKey(taskID int64, completedAt time.Time, occurrenceDueAt time.Time) string {
	message := fmt.Sprintf(
		"vbu:completion:v1:%d:%s:%s",
		taskID,
		completedAt.UTC().Format(time.RFC3339Nano),
		occurrenceDueAt.UTC().Format(time.RFC3339Nano),
	)
	mac := hmac.New(sha256.New, manager.secret)
	_, _ = mac.Write([]byte(message))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// IssueUndo signs a session-bound grant and returns its absolute expiry.
func (manager *CapabilityManager) IssueUndo(sessionID string, grant UndoGrant) (string, time.Time, error) {
	if !validUndoGrant(sessionID, grant) {
		return "", time.Time{}, errors.New("undo grant is invalid")
	}
	expiresAt := manager.now().UTC().Truncate(time.Second).Add(undoLifetime)
	payload := undoCapabilityPayload{
		Version: capabilityVersion, Purpose: undoPurpose, SessionID: sessionID,
		TaskID: grant.TaskID, Kind: grant.Kind, DoneAt: grant.DoneAt.Format(time.RFC3339Nano), ETag: grant.ETag,
		ExpiresAt: expiresAt.Unix(),
	}
	token, err := manager.signPayload(payload)
	if err != nil {
		return "", time.Time{}, err
	}
	return token, expiresAt, nil
}

// ParseUndo verifies signature, purpose, session, shape, and expiry.
func (manager *CapabilityManager) ParseUndo(sessionID string, token string) (UndoGrant, error) {
	var payload undoCapabilityPayload
	if err := manager.parsePayload(token, &payload); err != nil {
		return UndoGrant{}, err
	}
	doneAt, err := time.Parse(time.RFC3339Nano, payload.DoneAt)
	if err != nil {
		return UndoGrant{}, ErrInvalidCapability
	}
	grant := UndoGrant{TaskID: payload.TaskID, Kind: payload.Kind, DoneAt: doneAt, ETag: payload.ETag}
	if payload.Version != capabilityVersion || payload.Purpose != undoPurpose || payload.SessionID != sessionID ||
		!validUndoGrant(sessionID, grant) {
		return UndoGrant{}, ErrInvalidCapability
	}
	if !manager.now().Before(time.Unix(payload.ExpiresAt, 0)) {
		return UndoGrant{}, ErrExpiredCapability
	}
	return grant, nil
}

// IssueMarkerRepair signs a limited grant for missing internal markers.
func (manager *CapabilityManager) IssueMarkerRepair(sessionID string, grant MarkerRepairGrant) (string, error) {
	if !validMarkerRepairGrant(sessionID, grant) {
		return "", errors.New("marker repair grant is invalid")
	}
	payload := markerRepairCapabilityPayload{
		Version: capabilityVersion, Purpose: markerRepairPurpose, SessionID: sessionID,
		TaskID: grant.TaskID, MarkerTitles: grant.MarkerTitles, ETag: grant.ETag,
		ExpiresAt: manager.now().UTC().Truncate(time.Second).Add(repairLifetime).Unix(),
	}
	return manager.signPayload(payload)
}

// ParseMarkerRepair validates a session-bound marker-repair token.
func (manager *CapabilityManager) ParseMarkerRepair(sessionID string, token string) (MarkerRepairGrant, error) {
	var payload markerRepairCapabilityPayload
	if err := manager.parsePayload(token, &payload); err != nil {
		return MarkerRepairGrant{}, err
	}
	grant := MarkerRepairGrant{TaskID: payload.TaskID, MarkerTitles: payload.MarkerTitles, ETag: payload.ETag}
	if payload.Version != capabilityVersion || payload.Purpose != markerRepairPurpose || payload.SessionID != sessionID ||
		!validMarkerRepairGrant(sessionID, grant) {
		return MarkerRepairGrant{}, ErrInvalidCapability
	}
	if !manager.now().Before(time.Unix(payload.ExpiresAt, 0)) {
		return MarkerRepairGrant{}, ErrExpiredCapability
	}
	return grant, nil
}

// IssueRecurringRepair encrypts occurrence and schedule details in an expiring grant.
func (manager *CapabilityManager) IssueRecurringRepair(sessionID string, grant RecurringRepairGrant) (string, error) {
	if !validRecurringRepairGrant(sessionID, grant) {
		return "", errors.New("recurring repair grant is invalid")
	}
	payload := recurringRepairCapabilityPayload{
		Version: capabilityVersion, Purpose: recurringRepairPurpose, SessionID: sessionID,
		TaskID: grant.TaskID, ProjectID: grant.ProjectID, LiveETag: grant.LiveETag,
		CompletionKey: grant.CompletionKey, Outcome: grant.Outcome, SnapshotID: grant.SnapshotID,
		DueAt: formatOptionalInstant(grant.DueAt), StartAt: formatOptionalInstant(grant.StartAt),
		EndAt: formatOptionalInstant(grant.EndAt), RenewedDoneAt: formatOptionalInstant(grant.RenewedDoneAt),
		NativeStartAt: formatOptionalInstant(grant.NativeStartAt), NativeEndAt: formatOptionalInstant(grant.NativeEndAt),
		NativeDueAt: formatOptionalInstant(grant.NativeDueAt), TargetStartAt: formatOptionalInstant(grant.TargetStartAt),
		TargetEndAt: formatOptionalInstant(grant.TargetEndAt), TargetDueAt: formatOptionalInstant(grant.TargetDueAt),
		RepeatAfter: grant.RepeatAfter, RepeatMode: grant.RepeatMode,
		ExpiresAt: manager.now().UTC().Truncate(time.Second).Add(repairLifetime).Unix(),
	}
	return manager.sealPayload(payload)
}

// ParseRecurringRepair authenticates and validates an encrypted recurrence-repair grant.
func (manager *CapabilityManager) ParseRecurringRepair(sessionID string, token string) (RecurringRepairGrant, error) {
	var payload recurringRepairCapabilityPayload
	if err := manager.openPayload(token, &payload); err != nil {
		return RecurringRepairGrant{}, err
	}
	grant := RecurringRepairGrant{
		TaskID: payload.TaskID, ProjectID: payload.ProjectID, LiveETag: payload.LiveETag,
		CompletionKey: payload.CompletionKey, Outcome: payload.Outcome, SnapshotID: payload.SnapshotID,
		RepeatAfter: payload.RepeatAfter, RepeatMode: payload.RepeatMode,
	}
	if err := parseOptionalInstantFields(
		instantField{payload.DueAt, &grant.DueAt},
		instantField{payload.StartAt, &grant.StartAt},
		instantField{payload.EndAt, &grant.EndAt},
		instantField{payload.RenewedDoneAt, &grant.RenewedDoneAt},
		instantField{payload.NativeStartAt, &grant.NativeStartAt},
		instantField{payload.NativeEndAt, &grant.NativeEndAt},
		instantField{payload.NativeDueAt, &grant.NativeDueAt},
		instantField{payload.TargetStartAt, &grant.TargetStartAt},
		instantField{payload.TargetEndAt, &grant.TargetEndAt},
		instantField{payload.TargetDueAt, &grant.TargetDueAt},
	); err != nil {
		return RecurringRepairGrant{}, ErrInvalidCapability
	}
	if payload.Version != capabilityVersion ||
		payload.Purpose != recurringRepairPurpose ||
		payload.SessionID != sessionID ||
		!validRecurringRepairGrant(sessionID, grant) {
		return RecurringRepairGrant{}, ErrInvalidCapability
	}
	if !manager.now().Before(time.Unix(payload.ExpiresAt, 0)) {
		return RecurringRepairGrant{}, ErrExpiredCapability
	}
	return grant, nil
}

type instantField struct {
	encoded string
	target  *time.Time
}

func parseOptionalInstantFields(fields ...instantField) error {
	for _, field := range fields {
		value, err := parseOptionalInstant(field.encoded)
		if err != nil {
			return err
		}
		*field.target = value
	}
	return nil
}

func (manager *CapabilityManager) signPayload(payload any) (string, error) {
	encodedJSON, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("marshal capability: %w", err)
	}
	encodedPayload := base64.RawURLEncoding.EncodeToString(encodedJSON)
	return encodedPayload + "." + manager.signature(encodedPayload), nil
}

func (manager *CapabilityManager) parsePayload(token string, destination any) error {
	encodedPayload, signature, ok := strings.Cut(token, ".")
	if !ok || encodedPayload == "" || signature == "" || strings.Contains(signature, ".") {
		return ErrInvalidCapability
	}
	expected := manager.signature(encodedPayload)
	if len(signature) != len(expected) || !hmac.Equal([]byte(signature), []byte(expected)) {
		return ErrInvalidCapability
	}
	payload, err := base64.RawURLEncoding.DecodeString(encodedPayload)
	if err != nil {
		return ErrInvalidCapability
	}
	decoder := json.NewDecoder(bytes.NewReader(payload))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil {
		return ErrInvalidCapability
	}
	return nil
}

func (manager *CapabilityManager) sealPayload(payload any) (string, error) {
	plaintext, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("marshal sealed capability: %w", err)
	}
	aead, err := manager.capabilityAEAD()
	if err != nil {
		return "", err
	}
	nonce := make([]byte, aead.NonceSize(), aead.NonceSize()+len(plaintext)+aead.Overhead())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", fmt.Errorf("generate capability nonce: %w", err)
	}
	ciphertext := aead.Seal(nil, nonce, plaintext, []byte(recurringRepairPurpose))
	nonce = append(nonce, ciphertext...)
	return "rr." + base64.RawURLEncoding.EncodeToString(nonce), nil
}

func (manager *CapabilityManager) openPayload(token string, destination any) error {
	encoded, ok := strings.CutPrefix(token, "rr.")
	if !ok {
		return ErrInvalidCapability
	}
	sealed, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return ErrInvalidCapability
	}
	aead, err := manager.capabilityAEAD()
	if err != nil || len(sealed) <= aead.NonceSize() {
		return ErrInvalidCapability
	}
	plaintext, err := aead.Open(nil, sealed[:aead.NonceSize()], sealed[aead.NonceSize():], []byte(recurringRepairPurpose))
	if err != nil {
		return ErrInvalidCapability
	}
	decoder := json.NewDecoder(bytes.NewReader(plaintext))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil {
		return ErrInvalidCapability
	}
	return nil
}

func (manager *CapabilityManager) capabilityAEAD() (cipher.AEAD, error) {
	key := sha256.Sum256(append([]byte("vbu:recurring-repair:encryption:v1:"), manager.secret...))
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, fmt.Errorf("create capability cipher: %w", err)
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("create capability AEAD: %w", err)
	}
	return aead, nil
}

func (manager *CapabilityManager) signature(payload string) string {
	mac := hmac.New(sha256.New, manager.secret)
	_, _ = mac.Write([]byte("vbu:capability:v1:" + payload))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func validUndoGrant(sessionID string, grant UndoGrant) bool {
	validKind := grant.Kind == TaskKindOneTime || grant.Kind == TaskKindJob
	return sessionID != "" && grant.TaskID > 0 && validKind && !grant.DoneAt.IsZero() && grant.ETag != ""
}

func validMarkerRepairGrant(sessionID string, grant MarkerRepairGrant) bool {
	if sessionID == "" || grant.TaskID <= 0 || len(grant.MarkerTitles) == 0 || grant.ETag == "" {
		return false
	}
	seen := make(map[string]struct{}, len(grant.MarkerTitles))
	for _, title := range grant.MarkerTitles {
		if !isMarkerTitle(title) {
			return false
		}
		if _, exists := seen[title]; exists {
			return false
		}
		seen[title] = struct{}{}
	}
	return true
}

func validRecurringRepairGrant(sessionID string, grant RecurringRepairGrant) bool {
	validOutcome := grant.Outcome == CompletionOutcomeCompleted || grant.Outcome == CompletionOutcomeSkipped
	return sessionID != "" && grant.TaskID > 0 && grant.ProjectID > 0 && grant.LiveETag != "" &&
		grant.SnapshotID >= 0 && grant.SnapshotID != grant.TaskID && grant.CompletionKey != "" && validOutcome &&
		(legacyRecurringGrant(grant) || boundRecurringGrant(grant))
}

func boundRecurringGrant(grant RecurringRepairGrant) bool {
	if grant.RenewedDoneAt.IsZero() || grant.NativeDueAt.IsZero() {
		return false
	}
	switch grant.RepeatMode {
	case vikunja.RepeatModeMonthly:
		return grant.RepeatAfter >= 0
	case vikunja.RepeatModeScheduled, vikunja.RepeatModeFromCompletion:
		return grant.RepeatAfter > 0
	default:
		return false
	}
}

func legacyRecurringGrant(grant RecurringRepairGrant) bool {
	return grant.RenewedDoneAt.IsZero() && grant.NativeDueAt.IsZero() && grant.TargetDueAt.IsZero() &&
		grant.NativeStartAt.IsZero() && grant.NativeEndAt.IsZero() &&
		grant.TargetStartAt.IsZero() && grant.TargetEndAt.IsZero() &&
		grant.RepeatAfter == 0 && grant.RepeatMode == 0
}

func formatOptionalInstant(value time.Time) string {
	if value.IsZero() {
		return ""
	}
	return value.UTC().Format(time.RFC3339Nano)
}

func parseOptionalInstant(value string) (time.Time, error) {
	if value == "" {
		return time.Time{}, nil
	}
	return time.Parse(time.RFC3339Nano, value)
}

type undoCapabilityPayload struct {
	Version   int      `json:"v"`
	Purpose   string   `json:"purpose"`
	SessionID string   `json:"sid"`
	TaskID    int64    `json:"task_id"`
	Kind      TaskKind `json:"kind"`
	DoneAt    string   `json:"done_at"`
	ETag      string   `json:"etag"`
	ExpiresAt int64    `json:"exp"`
}

type markerRepairCapabilityPayload struct {
	Version      int      `json:"v"`
	Purpose      string   `json:"purpose"`
	SessionID    string   `json:"sid"`
	TaskID       int64    `json:"task_id"`
	MarkerTitles []string `json:"markers"`
	ETag         string   `json:"etag"`
	ExpiresAt    int64    `json:"exp"`
}

type recurringRepairCapabilityPayload struct {
	Version       int               `json:"v"`
	Purpose       string            `json:"purpose"`
	SessionID     string            `json:"sid"`
	TaskID        int64             `json:"task_id"`
	SnapshotID    int64             `json:"snapshot_id,omitempty"`
	ProjectID     int64             `json:"project_id"`
	LiveETag      string            `json:"live_etag"`
	CompletionKey string            `json:"completion_key"`
	Outcome       CompletionOutcome `json:"outcome"`
	DueAt         string            `json:"due_at"`
	StartAt       string            `json:"start_at"`
	EndAt         string            `json:"end_at"`
	RenewedDoneAt string            `json:"renewed_done_at,omitempty"`
	NativeStartAt string            `json:"native_start_at,omitempty"`
	NativeEndAt   string            `json:"native_end_at,omitempty"`
	NativeDueAt   string            `json:"native_due_at,omitempty"`
	TargetStartAt string            `json:"target_start_at,omitempty"`
	TargetEndAt   string            `json:"target_end_at,omitempty"`
	TargetDueAt   string            `json:"target_due_at,omitempty"`
	RepeatAfter   int64             `json:"repeat_after,omitempty"`
	RepeatMode    int               `json:"repeat_mode,omitempty"`
	ExpiresAt     int64             `json:"exp"`
}
