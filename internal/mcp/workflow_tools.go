package mcp

import (
	"context"

	"github.com/RevoTale/vikunja-better-ui/internal/service"
	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

type candidatesInput struct {
	TaskID int64  `json:"taskId"`
	Search string `json:"search"`
	Page   int64  `json:"page,omitempty"`
}

type candidatesOutput struct {
	Items   []vikunja.RelatedTask `json:"items"`
	HasMore bool                  `json:"hasMore"`
}

func relationCandidates(ctx context.Context, _ *sdk.CallToolRequest, in candidatesInput) (
	*sdk.CallToolResult, candidatesOutput, error,
) {
	c, err := requestCaller(ctx)
	if err != nil {
		return nil, candidatesOutput{}, err
	}
	if in.Page == 0 {
		in.Page = 1
	}
	if in.TaskID <= 0 || in.Page < 1 || in.Page > 1000000 || len(in.Search) > 250 {
		return nil, candidatesOutput{}, errorsForTool("Choose a positive task ID, valid page and search up to 250 bytes.")
	}
	page, err := service.FindRelationCandidates(ctx, c.client, in.TaskID, in.Search, in.Page)
	if err != nil {
		return nil, candidatesOutput{}, errorsForTool("Relation candidates could not be read. Check task access.")
	}
	out := candidatesOutput{Items: []vikunja.RelatedTask{}, HasMore: page.Page < page.TotalPages}
	for _, item := range page.Items {
		out.Items = append(out.Items, vikunja.RelatedTask{ID: item.ID, Title: item.Title, Done: item.Done,
			ProjectID: item.ProjectID})
	}
	return nil, out, nil
}

type reuseInput struct {
	Job       bool `json:"job"`
	Recurring bool `json:"recurring"`
}

type reuseOutput struct {
	Previous *taskDetail `json:"previous"`
}

func reuseValues(ctx context.Context, _ *sdk.CallToolRequest, in reuseInput) (*sdk.CallToolResult, reuseOutput, error) {
	c, user, _, err := userContext(ctx)
	if err != nil {
		return nil, reuseOutput{}, err
	}
	task, err := service.LatestCreatedTask(ctx, c.client, user.ID, in.Job, in.Recurring)
	if err != nil {
		return nil, reuseOutput{}, errorsForTool("Previous task could not be read. Check task and label access.")
	}
	if task == nil {
		return nil, reuseOutput{}, nil
	}
	previous := detail(*task, user.Settings.Timezone, c)
	return nil, reuseOutput{Previous: &previous}, nil
}

type savedCommentInput struct {
	TaskID    int64 `json:"taskId"`
	CommentID int64 `json:"commentId"`
}

func getComment(ctx context.Context, _ *sdk.CallToolRequest, in savedCommentInput) (
	*sdk.CallToolResult, commentSummary, error,
) {
	c, err := requestCaller(ctx)
	if err != nil {
		return nil, commentSummary{}, err
	}
	saved, err := c.client.TaskComment(ctx, in.TaskID, in.CommentID)
	if err != nil {
		return nil, commentSummary{}, errorsForTool("Comment could not be read. Check task ID, comment ID and access.")
	}
	return nil, summarizeComment(saved), nil
}

type repairReferencesInput struct {
	TaskID    int64   `json:"taskId"`
	CommentID *int64  `json:"commentId,omitempty"`
	TargetIDs []int64 `json:"targetIds"`
}

func repairReferences(ctx context.Context, _ *sdk.CallToolRequest, in repairReferencesInput) (
	*sdk.CallToolResult, service.ReferenceLinkResult, error,
) {
	var empty service.ReferenceLinkResult
	c, err := requestCaller(ctx)
	if err != nil {
		return nil, empty, err
	}
	if len(in.TargetIDs) == 0 || len(in.TargetIDs) > 20 {
		return nil, empty, errorsForTool("Choose 1 to 20 referenced target IDs.")
	}
	task, _, err := c.client.Task(ctx, in.TaskID)
	if err != nil || !service.CanChangeTaskRelations(task) {
		return nil, empty, errorsForTool("Check task access and whether its relations can be changed.")
	}
	content := task.Description
	if in.CommentID != nil {
		comment, readErr := c.client.TaskComment(ctx, in.TaskID, *in.CommentID)
		if readErr != nil {
			return nil, empty, errorsForTool("Referenced comment could not be read.")
		}
		content = comment.Comment
	}
	result, err := c.linker.Repair(ctx, task.ID, content, in.TargetIDs)
	if err != nil {
		return nil, empty, errorsForTool("Reload the content and select references still present.")
	}
	return nil, result, nil
}
