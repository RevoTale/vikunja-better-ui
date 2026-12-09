package vikunja

import (
	"context"
	"errors"
	"net/http"
	"strings"
)

// ErrTaskCreationForbidden identifies a rejection of the task POST itself.
var ErrTaskCreationForbidden = errors.New("task creation denied by Vikunja")

func safeRoute(path string) string {
	segments := strings.Split(strings.Trim(path, "/"), "/")
	for index, segment := range segments {
		switch segment {
		case "info", "user", "projects", "tasks", "labels", "comments", "attachments", "relations", "avatar", "mcp":
		default:
			segments[index] = "{id}"
		}
	}
	return strings.Join(segments, "/")
}

func requestOutcome(status int, err error) string {
	switch {
	case err == nil:
		return "success"
	case errors.Is(err, context.Canceled):
		return "canceled"
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	case status == 0:
		return "request_failed"
	case status < http.StatusMultipleChoices:
		return "invalid_response"
	default:
		return "http_error"
	}
}
