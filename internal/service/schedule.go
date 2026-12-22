package service

import (
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

// Overlap includes sessions crossing the week boundary and flexible windows
// ending beyond this week. Fetch recurrence sources even when overdue.
func scheduleFilter(start, end, now time.Time) string {
	lower, upper := start.Format(time.RFC3339), end.Format(time.RFC3339)
	filter := "(" + boundedPlanningFilter(start, end) +
		" || (start_date < '" + upper + "' && (end_date >= '" + lower + "' || due_date >= '" + lower + "'))" +
		" || (end_date < '" + lower + "' && due_date >= '" + upper + "')"
	if now.Before(end) {
		// Monthly rules can have repeat_after = 0. Vikunja cannot filter by repeat_mode.
		filter += " || (done = false && due_date < '" + lower + "')"
	}
	return filter + ")"
}

func buildSchedule(request WeekRequest, groups [][]vikunja.Task) WeekResult {
	start, end := requestedWeekRange(request)
	result := WeekResult{Start: start, End: end, Days: makeCalendarDays(start, end), IsComplete: true}
	for _, tasks := range groups {
		for i := range tasks {
			task := &tasks[i]
			if !matchesCalendarLabels(*task, request.LabelIDs) || !matchesPriority(task.Priority, request.Priority) {
				continue
			}
			source := taskListCandidate{Task: task, Classification: ClassifyTask(*task)}
			if source.Classification.Kind == TaskKindInvalid {
				continue
			}
			slot := source.schedule()
			first, last := scheduleBounds(source.Classification.Kind, slot)
			if !result.placeSchedule(source, slot, first, last, false) || !result.forecastSchedule(source, slot, request) {
				return incompleteWeek(start, end, request.ProjectID, ListIssueTooLarge, nil)
			}
		}
	}
	return result
}

func (source taskListCandidate) schedule() jobSchedule {
	return jobSchedule{StartAt: source.Task.StartDate, EndAt: source.Task.EndDate, DueAt: source.Task.DueDate}
}

func (source taskListCandidate) projection(slot jobSchedule) WeekProjection {
	return WeekProjection{
		Source: weekTaskListItem(source), StartAt: slot.StartAt, EndAt: slot.EndAt,
		DueAt: slot.DueAt, HasDueTime: !source.Classification.DateOnly,
	}
}

func scheduleBounds(kind TaskKind, slot jobSchedule) (time.Time, time.Time) {
	if kind == TaskKindJob && !slot.StartAt.IsZero() && slot.EndAt.After(slot.StartAt) {
		return slot.StartAt, slot.EndAt.Add(-time.Nanosecond)
	}
	// An ordinary repeat has availability and a deadline, no planned finish.
	if kind == TaskKindRecurring && !slot.DueAt.IsZero() {
		slot.EndAt = time.Time{}
	}
	first, last := slot.EndAt, slot.DueAt
	if first.IsZero() || (!last.IsZero() && last.Before(first)) {
		first, last = last, first
	}
	if last.IsZero() {
		last = first
	}
	if !slot.StartAt.IsZero() && slot.StartAt.Before(first) {
		first = slot.StartAt
	}
	return first, last
}

func (result *WeekResult) placeSchedule(
	source taskListCandidate, slot jobSchedule, first, last time.Time, projected bool,
) bool {
	if first.IsZero() || last.Before(result.Start) || !first.Before(result.End) {
		return true
	}
	for i := range result.Days {
		day := &result.Days[i]
		if last.Before(day.Date) {
			break
		}
		if i+1 < len(result.Days) && !first.Before(result.Days[i+1].Date) {
			continue
		}
		if result.projectionCount >= maxCalendarProjections {
			return false
		}
		result.projectionCount++
		if projected {
			day.Projections = append(day.Projections, source.projection(slot))
		} else {
			day.Items = append(day.Items, weekTaskListItem(source))
		}
	}
	return true
}

func (source taskListCandidate) canForecast(schedule bool) bool {
	task := source.Task
	if task.Done || !source.Classification.Recurring || task.DueDate.IsZero() {
		return false
	}
	// Only the grid previews cycles that depend on future completion.
	return schedule || task.RepeatMode == 0 || task.RepeatMode == 1
}

func (result *WeekResult) forecastSchedule(source taskListCandidate, slot jobSchedule, request WeekRequest) bool {
	if !source.canForecast(request.Schedule) {
		return true
	}
	from := request.Now
	if result.Start.After(from) {
		from = result.Start
	}
	if !from.Before(result.End) {
		return true
	}
	slot = scheduleAnchor(source, slot, from, request.Location)
	for range maxCalendarProjections + 1 {
		next, ok := nextScheduleSlot(source, slot, request.Location)
		if !ok || slot.DueAt.IsZero() || !next.DueAt.After(slot.DueAt) {
			// One unresolvable series must not erase other work or saved history.
			result.IsComplete = false
			result.Issue = &ListIssue{Code: ListIssueProjectionUnavailable, ProjectID: request.ProjectID}
			return true
		}
		first, last := next.DueAt, next.DueAt
		if request.Schedule {
			first, last = scheduleBounds(source.Classification.Kind, next)
		}
		if !first.Before(result.End) {
			return true
		}
		if first.Before(from) {
			first = from
		}
		if !last.Before(from) && !result.placeSchedule(source, next, first, last, true) {
			return false
		}
		slot = next
	}
	return false
}

// Jump over elapsed fixed intervals without stepping through every missed occurrence.
func scheduleAnchor(source taskListCandidate, slot jobSchedule, from time.Time, location *time.Location) jobSchedule {
	task := source.Task
	if !slot.DueAt.Before(from) || task.RepeatMode == 1 {
		return slot
	}
	if source.Classification.Kind == TaskKindJob && task.RepeatMode == vikunja.RepeatModeFromCompletion {
		// These depend on the previous session's end, including any midnight crossing.
		return slot
	}
	if source.Classification.DateOnly || source.Classification.FixedDueTime {
		step := task.RepeatAfter / recurrenceDaySeconds
		days := recurrenceDaysBetween(slot.DueAt, from, location)
		if step > 0 && days > step && task.RepeatAfter%recurrenceDaySeconds == 0 {
			skip := (days - 1) / step * step
			slot.DueAt = slot.DueAt.In(location).AddDate(0, 0, int(skip))
		}
		return slot
	}
	first := nextProjectedDue(*task, slot.DueAt)
	if first.IsZero() || !first.Before(from) {
		return slot
	}
	step := time.Duration(task.RepeatAfter) * time.Second
	previous := from.Add(-(from.Sub(first) % step))
	if previous.Equal(from) {
		previous = previous.Add(-step)
	}
	if source.Classification.Kind == TaskKindJob {
		slot.StartAt = previous.Add(slot.StartAt.Sub(slot.DueAt))
		slot.EndAt = previous.Add(slot.EndAt.Sub(slot.DueAt))
	}
	slot.DueAt = previous
	return slot
}

func nextScheduleSlot(source taskListCandidate, slot jobSchedule, location *time.Location) (jobSchedule, bool) {
	task := source.Task
	if source.Classification.Kind == TaskKindJob {
		before := *task
		before.StartDate, before.EndDate, before.DueDate = slot.StartAt, slot.EndAt, slot.DueAt
		anchor := slot.StartAt
		if task.RepeatMode == vikunja.RepeatModeFromCompletion {
			anchor = slot.EndAt
		}
		next, err := targetRecurringJobSchedule(before, anchor, location)
		return next, err == nil
	}
	due, err := nextScheduleDue(source, slot.DueAt, location)
	if err != nil || due.IsZero() {
		return jobSchedule{}, false
	}
	next := jobSchedule{DueAt: due}
	if hasLabel(task.Labels, recurringAvailabilityLabel) {
		days, err := recurringAvailabilityDays(*task, location)
		if err != nil {
			return jobSchedule{}, false
		}
		local := due.In(location)
		date := time.Date(local.Year(), local.Month(), local.Day()-days, 0, 0, 0, 0, time.UTC)
		next.StartAt, err = renewedAvailabilityStart(date, *task, location)
		if err != nil {
			return jobSchedule{}, false
		}
	}
	return next, true
}

func nextScheduleDue(source taskListCandidate, current time.Time, location *time.Location) (time.Time, error) {
	task := source.Task
	if source.Classification.FixedDueTime {
		return resolveCompletionDateDueTime(current, task.DueDate, task.RepeatAfter, location)
	}
	next := nextProjectedDue(*task, current)
	if !source.Classification.DateOnly || next.IsZero() {
		return next, nil
	}
	if task.RepeatMode != 1 && task.RepeatAfter%recurrenceDaySeconds == 0 {
		next = current.In(location).AddDate(0, 0, int(task.RepeatAfter/recurrenceDaySeconds))
	}
	return ResolveDateOnly(next.In(location).Format(time.DateOnly), location)
}
