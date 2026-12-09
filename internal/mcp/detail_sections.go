package mcp

import (
	"slices"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

type relationSummary struct {
	Kind   vikunja.RelationKind `json:"kind"`
	TaskID int64                `json:"taskId"`
	Title  string               `json:"title"`
	Done   bool                 `json:"done"`
}

func summarizeRelations(relations map[vikunja.RelationKind][]vikunja.RelatedTask, output *taskDetail) {
	kinds := make([]vikunja.RelationKind, 0, len(relations))
	for kind := range relations {
		kinds = append(kinds, kind)
	}
	slices.Sort(kinds)
	for _, kind := range kinds {
		for _, task := range relations[kind] {
			if len(output.Relations) == maxMetadataItems {
				output.RelationsTruncated = true
				return
			}
			output.Relations = append(output.Relations, relationSummary{Kind: kind, TaskID: task.ID, Title: task.Title,
				Done: task.Done})
		}
	}
}
