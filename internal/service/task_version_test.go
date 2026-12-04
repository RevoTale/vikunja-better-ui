package service

import (
	"testing"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

func TestTaskVersionRejectsUnrepresentableTime(t *testing.T) {
	task := vikunja.Task{ID: 1, DueDate: time.Date(10000, time.January, 1, 0, 0, 0, 0, time.UTC)}
	if version := TaskVersion(task); version != "" {
		t.Fatalf("unrepresentable task received edit token %q", version)
	}
}

func TestAttachmentEditVersionPreservesConflictsAcrossTimestampChanges(t *testing.T) {
	t.Parallel()
	before := vikunja.Task{ID: 42, Title: "Original", Updated: time.Unix(10, 0)}
	token := AttachmentEditVersion(before)
	after := before
	after.Updated = time.Unix(20, 0)
	if !MatchesEditVersion(after, token) || MatchesEditVersion(after, TaskVersion(before)) {
		t.Fatal("only the attachment editor should accept a later timestamp")
	}
	after.Description = "Concurrent edit"
	if MatchesEditVersion(after, token) {
		t.Fatal("attachment editor accepted a concurrent description change")
	}
	after = before
	after.ID++
	if MatchesEditVersion(after, token) {
		t.Fatal("attachment token matched a different task")
	}
}
