package resolver

import (
	"testing"

	"github.com/RevoTale/vikunja-better-ui/internal/graphql/model"
	"github.com/RevoTale/vikunja-better-ui/internal/service"
	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

func TestScheduleProjectionIssue(t *testing.T) {
	t.Parallel()
	issue := taskPageIssueModel(&service.ListIssue{Code: service.ListIssueProjectionUnavailable})
	if issue.Code != model.PageIssueCodeProjectionUnavailable || issue.Message == "" {
		t.Fatalf("unexpected forecast issue: %+v", issue)
	}
}

func TestScheduleLabelColors(t *testing.T) {
	t.Parallel()
	color := "ab1234"
	label := labelModel(vikunja.Label{ID: 2, Title: "Work", HexColor: color})
	if label.HexColor == nil || *label.HexColor != color {
		t.Fatal("ordinary label color missing")
	}
	if labelModel(vikunja.Label{Title: "vbu:job", HexColor: color}).HexColor != nil ||
		labelModel(vikunja.Label{Title: "No color"}).HexColor != nil {
		t.Fatal("unexpected color")
	}
}
