package service

import (
	"testing"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

func TestPlanningWeekIncludesEndOnlyAndChoosesEligibleDateOnce(t *testing.T) {
	t.Parallel()
	date := func(day int) time.Time { return time.Date(2026, time.November, day, 12, 0, 0, 0, time.UTC) }
	tasks := []vikunja.Task{
		{ID: 1, EndDate: date(3)},
		{ID: 2, EndDate: date(1), DueDate: date(5)},
		{ID: 3, EndDate: date(4), DueDate: date(6)},
		{ID: 4, StartDate: date(2), EndDate: date(30)},
	}
	view := BuildWeekView(tasks, WeekRequest{Now: date(3), Location: time.UTC, WeekStart: time.Monday})
	if !view.IsComplete || len(view.Days) != 7 {
		t.Fatalf("week = %#v", view)
	}
	assertTaskIDs(t, view.Days[1].Items, 1)
	assertTaskIDs(t, view.Days[2].Items, 3)
	assertTaskIDs(t, view.Days[3].Items, 2)
	assertTaskIDs(t, view.Days[4].Items)
}

func TestSessionOrderPrecedesDeadlinesInsideItsInterval(t *testing.T) {
	t.Parallel()
	location := kyivLocation(t)
	day := time.Date(2026, time.December, 22, 0, 0, 0, 0, location)
	at := func(hour int) time.Time { return day.Add(time.Duration(hour) * time.Hour) }
	work := at(8).Add(30 * time.Minute)
	tasks := []vikunja.Task{
		{ID: 1, DueDate: at(11), StartDate: at(1), RepeatAfter: 86400},
		{ID: 2, DueDate: at(9)},
		{ID: 3, StartDate: work, EndDate: work.Add(4 * time.Hour), DueDate: at(13), Labels: labels(jobLabel)},
		{ID: 4, StartDate: at(7), EndDate: at(10)},
		{ID: 5, DueDate: day.AddDate(0, 0, 1).Add(-time.Second), Labels: labels(dateOnlyLabel)},
	}
	now := at(8)
	request := WeekRequest{Now: now, Location: location, WeekStart: time.Monday}
	assertTaskIDs(t, BuildDayView(tasks, request).Days[0].Items, 3, 2, 4, 1, 5)
	assertTaskIDs(t, BuildWeekView(tasks, request).Days[1].Items, 3, 2, 4, 1, 5)
	for _, scope := range []TaskScope{TaskScopeToday, TaskScopePeriod} {
		client := &listClientStub{pages: []vikunja.TaskPage{{
			Items: tasks, Total: int64(len(tasks)), Page: 1, TotalPages: 1, PerPage: 1000,
		}}}
		list := ListRequest{Scope: scope, Now: now, Location: location, Timezone: "Europe/Kyiv", Page: 1, PageSize: 2}
		if scope == TaskScopePeriod {
			list.PeriodFrom, list.PeriodBefore = day, day.AddDate(0, 0, 1)
		}
		page, err := ListTasks(t.Context(), client, list)
		if err != nil || !page.IsComplete || !page.HasMore || len(client.queries) != 1 {
			t.Fatalf("%s: expected one complete paged read, got %+v, %v", scope, page, err)
		}
		assertTaskIDs(t, page.Items, 3, 2)
	}
}

func TestTodayBacklogAndTimedOrderAtDeadline(t *testing.T) {
	t.Parallel()
	day := time.Date(2026, time.December, 22, 0, 0, 0, 0, kyivLocation(t))
	start := day.Add(8*time.Hour + 30*time.Minute)
	due := day.Add(9 * time.Hour)
	tasks := []vikunja.Task{
		{ID: 1, DueDate: due, Priority: 5},
		{ID: 2, StartDate: start, EndDate: start.Add(4 * time.Hour),
			DueDate: day.Add(13 * time.Hour), Labels: labels(jobLabel)},
		{ID: 3, DueDate: day.Add(-time.Minute)},
		{ID: 4, EndDate: day.Add(11 * time.Hour), DueDate: day.Add(16 * time.Hour)},
	}
	today := func(now time.Time) []TaskListItem {
		return BuildTaskList(tasks, nil, TaskScopeToday, now, day.Location(), time.Monday)
	}
	assertTaskIDs(t, today(due), 3, 2, 1, 4)
	now := due.Add(10 * time.Minute)
	assertTaskIDs(t, today(now), 3, 1, 2, 4)
	request := WeekRequest{Now: now, Location: day.Location(), WeekStart: time.Monday}
	assertTaskIDs(t, BuildDayView(tasks, request).Days[0].Items, 1, 2, 4)
	assertTaskIDs(t, BuildWeekView(tasks, request).Days[1].Items, 1, 2, 4)
	period := ListRequest{Now: now, PeriodFrom: day, PeriodBefore: day.AddDate(0, 0, 1), Location: day.Location()}
	candidates := make([]taskListCandidate, len(tasks))
	for i := range tasks {
		candidates[i] = taskListCandidate{Task: &tasks[i], Classification: ClassifyTask(tasks[i])}
	}
	filtered := filterPlanningPeriod(candidates, period)
	for i, id := range []int64{3, 1, 2, 4} {
		if len(filtered) <= i || filtered[i].Task.ID != id {
			t.Fatalf("expected task %d at position %d in period", id, i)
		}
	}
	assertTaskIDs(t, today(day.Add(12*time.Hour)), 3, 1, 2, 4)
}

func TestCalendarSessionTiesAndProjectedStarts(t *testing.T) {
	t.Parallel()
	start := time.Date(2026, time.December, 22, 8, 30, 0, 0, kyivLocation(t))
	short := recurringJobAt(start, recurrenceDaySeconds, 0)
	short.ID = 1
	long := short
	long.ID, long.Priority = 2, 5
	long.EndDate, long.DueDate = start.Add(4*time.Hour), start.Add(5*time.Hour)
	repeat := vikunja.Task{ID: 3, DueDate: start.Add(30 * time.Minute), RepeatAfter: recurrenceDaySeconds,
		StartDate: start.Add(-time.Hour), EndDate: start.AddDate(0, 0, 2)}
	tasks := []vikunja.Task{repeat, long, short}
	request := WeekRequest{Now: start, Location: start.Location(), WeekStart: time.Monday}
	view := BuildWeekView(tasks, request)
	assertTaskIDs(t, view.Days[1].Items, 1, 2, 3)
	projections := view.Days[2].Projections
	if len(projections) != 3 || projections[0].Source.Task.ID != 1 ||
		projections[1].Source.Task.ID != 2 || projections[2].Source.Task.ID != 3 {
		t.Fatalf("Wednesday projections = %+v", projections)
	}
	request.Schedule = true
	schedule := BuildWeekView(tasks, request)
	assertTaskIDs(t, schedule.Days[2].Items)
}
