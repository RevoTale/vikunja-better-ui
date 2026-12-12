package service

import (
	"cmp"
	"context"
	"errors"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

// WeekRequest selects a local calendar week and optional project filter.
type WeekRequest struct {
	Containing time.Time
	Now        time.Time
	Location   *time.Location
	Timezone   string
	WeekStart  time.Weekday
	ProjectID  *int64
	LabelIDs   []int64
	Priority   *int64
	Schedule   bool
	singleDay  bool
}

// WeekProjection is a computed occurrence, not a persisted upstream task.
type WeekProjection struct {
	Source     TaskListItem
	StartAt    time.Time
	EndAt      time.Time
	DueAt      time.Time
	HasDueTime bool
}

// WeekDay separates real tasks from computed occurrences on one local date.
type WeekDay struct {
	Date        time.Time
	Items       []TaskListItem
	Projections []WeekProjection
}

// WeekResult retains calendar bounds even when loading cannot complete.
type WeekResult struct {
	Start           time.Time
	End             time.Time
	Days            []WeekDay
	IsComplete      bool
	Issue           *ListIssue
	projectionCount int
}

const maxCalendarProjections = 10000

// ListWeek fetches bounded fresh candidates before computing deterministic occurrences.
func ListWeek(ctx context.Context, client taskListClient, request WeekRequest) (WeekResult, error) {
	if err := validatePriority(request.Priority); err != nil {
		return WeekResult{}, err
	}
	if request.Location == nil || request.Timezone == "" {
		return WeekResult{}, errors.New("timezone is required")
	}
	start, end := requestedWeekRange(request)
	query := weekTaskQuery(request, start, end)
	firstPage, err := client.TasksPage(ctx, query)
	if err != nil {
		return incompleteWeek(start, end, request.ProjectID, ListIssueUpstreamPartial, err), nil
	}
	if firstPage.Total > maxCandidateTasks {
		return incompleteWeek(start, end, request.ProjectID, ListIssueTooLarge, nil), nil
	}
	pages, err := loadRemainingTaskPages(ctx, client, query, firstPage.TotalPages)
	if err != nil {
		return incompleteWeek(start, end, request.ProjectID, ListIssueUpstreamPartial, err), nil
	}
	taskGroups := make([][]vikunja.Task, 1, len(pages)+1)
	taskGroups[0] = firstPage.Items
	loaded := int64(len(firstPage.Items))
	for _, page := range pages {
		if page.Total != firstPage.Total || page.TotalPages != firstPage.TotalPages {
			return incompleteWeek(start, end, request.ProjectID, ListIssueUpstreamPartial, vikunja.ErrRejectedResponse), nil
		}
		loaded += int64(len(page.Items))
		taskGroups = append(taskGroups, page.Items)
	}
	if loaded != firstPage.Total {
		return incompleteWeek(start, end, request.ProjectID, ListIssueUpstreamPartial, vikunja.ErrRejectedResponse), nil
	}
	return buildWeekView(request, taskGroups...), nil
}

// BuildWeekView groups supplied tasks and deterministic projections by local day.
func BuildWeekView(tasks []vikunja.Task, request WeekRequest) WeekResult {
	return buildWeekView(request, tasks)
}

func buildWeekView(request WeekRequest, taskGroups ...[]vikunja.Task) WeekResult {
	location := request.Location
	if location == nil {
		location = time.UTC
	}
	request.Location = location
	if request.Schedule {
		return buildSchedule(request, taskGroups)
	}
	start, end := requestedWeekRange(request)
	result := WeekResult{Start: start, End: end, Days: makeCalendarDays(start, end), IsComplete: true}

	for _, tasks := range taskGroups {
		for index := range tasks {
			task := &tasks[index]
			classification := ClassifyTask(*task)
			if task.Done || !matchesCalendarLabels(*task, request.LabelIDs) ||
				!matchesPriority(task.Priority, request.Priority) {
				continue
			}
			candidate := taskListCandidate{Task: task, Classification: classification}
			finish := finishInPeriod(*task, classification, ListRequest{PeriodFrom: start, PeriodBefore: end})
			if !finish.IsZero() {
				dayIndex := weekDayIndex(start, finish, location)
				if dayIndex >= 0 {
					result.Days[dayIndex].Items = append(
						result.Days[dayIndex].Items,
						weekTaskListItem(candidate),
					)
				}
			}
			appendWeekProjections(&result, candidate, request.Now, location)
			if !result.IsComplete {
				return incompleteWeek(start, end, request.ProjectID, ListIssueTooLarge, nil)
			}
		}
	}

	for index := range result.Days {
		compareItems := compareWeekTaskListItem(request.Now, result.Days[index].Date)
		slices.SortFunc(result.Days[index].Items, compareItems)
		slices.SortFunc(result.Days[index].Projections, compareWeekProjection)
	}
	return result
}

func weekTaskListItem(candidate taskListCandidate) TaskListItem {
	return TaskListItem{
		Task:           *candidate.Task,
		Classification: candidate.Classification,
		ProjectTitle:   candidate.ProjectTitle,
	}
}

func compareWeekTaskListItem(now, day time.Time) func(TaskListItem, TaskListItem) int {
	period := ListRequest{PeriodFrom: day, PeriodBefore: day.AddDate(0, 0, 1)}
	return func(left TaskListItem, right TaskListItem) int {
		leftAt := finishInPeriod(left.Task, left.Classification, period)
		rightAt := finishInPeriod(right.Task, right.Classification, period)
		return compareDateScope(
			taskListCandidate{Task: &left.Task}, taskListCandidate{Task: &right.Task}, leftAt, rightAt, now,
		)
	}
}

func requestedWeekRange(request WeekRequest) (time.Time, time.Time) {
	containing := request.Containing
	if containing.IsZero() {
		containing = request.Now
	}
	if request.singleDay {
		end := nextLocalDay(containing, request.Location)
		return end.AddDate(0, 0, -1), end
	}
	return weekRange(containing, request.Location, request.WeekStart)
}

func weekTaskQuery(request WeekRequest, start time.Time, end time.Time) vikunja.TaskQuery {
	dateFilter := boundedPlanningFilter(start, end)
	currentStart, _ := weekRange(request.Now, request.Location, request.WeekStart)
	if request.singleDay {
		currentStart = nextLocalDay(request.Now, request.Location).AddDate(0, 0, -1)
	}
	if start.After(currentStart) {
		dateFilter = "(" + dateFilter + " || (repeat_after > 0 && due_date < '" +
			end.Format(time.RFC3339) + "'))"
	}
	filterParts := []string{"done = false", dateFilter}
	if request.Schedule {
		filterParts = []string{scheduleFilter(start, end, request.Now)}
	}
	filterParts = appendProjectFilter(filterParts, request.ProjectID)
	filterParts = appendPriorityFilter(filterParts, request.Priority)
	if len(request.LabelIDs) > 0 {
		filterParts = append(filterParts, "labels in "+joinIDs(request.LabelIDs))
	}
	includeNulls := false
	return vikunja.TaskQuery{
		IncludeCommentCount: true,
		Page:                1, PerPage: upstreamTaskPageSize, Filter: strings.Join(filterParts, " && "),
		FilterTimezone: request.Timezone, FilterIncludeNulls: &includeNulls,
	}
}

func incompleteWeek(
	start time.Time,
	end time.Time,
	projectID *int64,
	code ListIssueCode,
	cause error,
) WeekResult {
	return WeekResult{
		Start: start, End: end, Days: makeCalendarDays(start, end),
		Issue: &ListIssue{Code: code, ProjectID: projectID, Cause: cause},
	}
}

func weekRange(containing time.Time, location *time.Location, weekStart time.Weekday) (time.Time, time.Time) {
	if weekStart < time.Sunday || weekStart > time.Saturday {
		weekStart = time.Monday
	}
	local := containing.In(location)
	day := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, location)
	daysSinceStart := (int(day.Weekday()) - int(weekStart) + daysPerWeek) % daysPerWeek
	start := day.AddDate(0, 0, -daysSinceStart)
	return start, start.AddDate(0, 0, daysPerWeek)
}

func makeCalendarDays(start time.Time, end time.Time) []WeekDay {
	days := make([]WeekDay, 0, daysPerWeek)
	for date := start; date.Before(end); date = date.AddDate(0, 0, 1) {
		days = append(days, WeekDay{Date: date})
	}
	return days
}

func appendWeekProjections(
	result *WeekResult,
	source taskListCandidate,
	now time.Time,
	location *time.Location,
) {
	task := source.Task
	if !source.Classification.Recurring ||
		(task.RepeatMode != 0 && task.RepeatMode != 1) {
		return
	}

	start := result.Start
	if now.After(start) {
		start = now
	}
	due := firstProjectedDue(*task, start)
	for ; !due.IsZero() && due.Before(result.End); due = nextProjectedDue(*task, due) {
		if due.Before(now) {
			continue
		}
		index := weekDayIndex(result.Start, due, location)
		if index < 0 {
			continue
		}
		if result.projectionCount == maxCalendarProjections {
			result.IsComplete = false
			return
		}
		projection := WeekProjection{
			Source: TaskListItem{
				Task: *task, Classification: source.Classification, ProjectTitle: source.ProjectTitle,
			},
			DueAt: due, HasDueTime: !source.Classification.DateOnly,
		}
		if source.Classification.Kind == TaskKindJob {
			projection.StartAt = due.Add(task.StartDate.Sub(task.DueDate))
			projection.EndAt = due.Add(task.EndDate.Sub(task.DueDate))
		}
		result.Days[index].Projections = append(result.Days[index].Projections, projection)
		result.projectionCount++
	}
}

func firstProjectedDue(task vikunja.Task, start time.Time) time.Time {
	due := nextProjectedDue(task, task.DueDate)
	if due.IsZero() || !due.Before(start) {
		return due
	}
	if task.RepeatMode == 1 {
		for due.Before(start) {
			due = nextProjectedDue(task, due)
			if due.IsZero() {
				return due
			}
		}
		return due
	}
	step := time.Duration(task.RepeatAfter) * time.Second
	due = start.Add(-(start.Sub(due) % step))
	if due.Before(start) {
		due = due.Add(step)
	}
	return due
}

func nextProjectedDue(task vikunja.Task, due time.Time) time.Time {
	if task.RepeatMode == 1 {
		next := due.AddDate(0, 1, 0)
		if next.After(due) {
			return next
		}
		return time.Time{}
	}
	if task.RepeatAfter <= 0 || task.RepeatAfter > int64(math.MaxInt64/time.Second) {
		return time.Time{}
	}
	next := due.Add(time.Duration(task.RepeatAfter) * time.Second)
	if !next.After(due) {
		return time.Time{}
	}
	return next
}

func weekDayIndex(start time.Time, value time.Time, location *time.Location) int {
	local := value.In(location)
	date := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, location)
	for index := range 7 {
		if start.AddDate(0, 0, index).Equal(date) {
			return index
		}
	}
	return -1
}

func compareWeekProjection(left WeekProjection, right WeekProjection) int {
	if result := left.DueAt.Compare(right.DueAt); result != 0 {
		return result
	}
	if result := cmp.Compare(right.Source.Task.Priority, left.Source.Task.Priority); result != 0 {
		return result
	}
	if result := cmp.Compare(left.Source.Task.Title, right.Source.Task.Title); result != 0 {
		return result
	}
	return cmp.Compare(left.Source.Task.ID, right.Source.Task.ID)
}
