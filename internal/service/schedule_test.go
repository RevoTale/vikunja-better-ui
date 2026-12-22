package service

import (
	"context"
	"testing"
	"time"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
)

func scheduleRequest() WeekRequest {
	return WeekRequest{Now: time.Date(2026, time.December, 16, 8, 0, 0, 0, time.UTC), Location: time.UTC,
		Timezone: "UTC", WeekStart: time.Monday, Schedule: true}
}

func TestSchedulePreviewsSessionEndAndUsesRenewedTime(t *testing.T) {
	t.Parallel()
	req := scheduleRequest()
	start := req.Now.Add(time.Hour)
	task := vikunja.Task{ID: 1, Labels: labels(jobLabel), StartDate: start, EndDate: start.Add(time.Hour),
		DueDate: start.Add(90 * time.Minute), RepeatMode: vikunja.RepeatModeFromCompletion, RepeatAfter: 2 * 86400}
	view := BuildWeekView([]vikunja.Task{task}, req)
	friday := view.Days[4].Projections
	if !view.IsComplete || len(friday) != 1 || !friday[0].StartAt.Equal(task.EndDate.Add(48*time.Hour)) ||
		!friday[0].DueAt.Equal(start.Add(50*time.Hour+30*time.Minute)) {
		t.Fatalf("Friday forecast = %+v", friday)
	}
	next, err := targetRecurringJobSchedule(task, task.DueDate, time.UTC)
	if err != nil {
		t.Fatal(err)
	}
	task.StartDate, task.EndDate, task.DueDate = next.StartAt, next.EndAt, next.DueAt
	view = BuildWeekView([]vikunja.Task{task}, req)
	got := view.Days[4]
	if len(got.Items) != 1 || len(got.Projections) != 0 || got.Items[0].Task.StartDate.Minute() != 30 {
		t.Fatalf("Friday renewed = %+v", got)
	}
	req.Schedule = false
	if got := BuildWeekView([]vikunja.Task{task}, req).Days[6].Projections; len(got) != 0 {
		t.Fatalf("legacy Week forecast = %+v", got)
	}
}

func TestScheduleGroupsWindowsAndSavedHistory(t *testing.T) {
	t.Parallel()
	req := scheduleRequest()
	monday := req.Now.AddDate(0, 0, -2)
	tasks := []vikunja.Task{
		{ID: 1, StartDate: monday, EndDate: req.Now, DueDate: req.Now.AddDate(0, 0, 2)},
		{ID: 2, StartDate: monday, EndDate: monday.Add(time.Hour), DueDate: monday.Add(2 * time.Hour),
			Done: true, DoneAt: req.Now, Labels: labels(jobLabel, recurrenceHistoryLabel, skippedLabel)},
		{ID: 3},
		{ID: 4, StartDate: monday.Add(-9 * time.Hour), EndDate: monday.Add(-7 * time.Hour),
			DueDate: monday, Labels: labels(jobLabel)},
		{ID: 5, StartDate: monday.Add(-time.Hour), EndDate: monday.AddDate(0, 0, 9)},
	}
	page := vikunja.TaskPage{Items: tasks, Total: int64(len(tasks)), Page: 1, TotalPages: 1}
	client := &listClientStub{pages: []vikunja.TaskPage{page}}
	view, err := ListWeek(context.Background(), client, req)
	if err != nil || !view.IsComplete || len(client.queries) != 1 {
		t.Fatalf("list failed %v, requests %d", err, len(client.queries))
	}
	assertTaskIDs(t, view.Days[0].Items, 1, 2, 4, 5)
	if view.Days[0].Items[1].Classification.Outcome != CompletionOutcomeSkipped {
		t.Fatal("lost recorded skip")
	}
	for _, day := range view.Days[1:5] {
		assertTaskIDs(t, day.Items, 1, 5)
	}
	for _, day := range view.Days[5:] {
		assertTaskIDs(t, day.Items, 5)
	}
}

func TestScheduleNoHistoricalBackfill(t *testing.T) {
	t.Parallel()
	req := scheduleRequest()
	task := vikunja.Task{ID: 1, DueDate: req.Now.AddDate(0, 0, -2), RepeatAfter: 86400}
	view := BuildWeekView([]vikunja.Task{task}, req)
	assertTaskIDs(t, view.Days[0].Items, 1)
	if len(view.Days[1].Projections) != 0 || len(view.Days[3].Projections) != 1 {
		t.Fatal("expected only upcoming repeats")
	}
}

func TestScheduleCalendarDayAcrossDST(t *testing.T) {
	t.Parallel()
	location, err := time.LoadLocation("Europe/Kyiv")
	if err != nil {
		t.Fatal(err)
	}
	req := scheduleRequest()
	req.Location, req.Timezone = location, location.String()
	req.Now = time.Date(2026, time.March, 28, 9, 0, 0, 0, location)
	task := vikunja.Task{ID: 1, DueDate: time.Date(2026, time.March, 28, 23, 59, 59, 0, location).UTC(),
		RepeatAfter: 86400, Labels: labels(dateOnlyLabel)}
	job := vikunja.Task{ID: 2, StartDate: req.Now, EndDate: req.Now.Add(time.Hour),
		DueDate: req.Now.Add(90 * time.Minute), RepeatAfter: 86400, RepeatMode: vikunja.RepeatModeFromCompletion,
		Labels: labels(jobLabel, fixedDueTimeLabel)}
	view := BuildWeekView([]vikunja.Task{task, job}, req)
	sunday := view.Days[6].Projections
	if len(sunday) != 2 || sunday[0].HasDueTime || sunday[0].DueAt.In(location).Hour() != 23 ||
		sunday[1].StartAt.In(location).Hour() != 9 {
		t.Fatalf("Sunday forecasts = %+v", sunday)
	}
	req.Schedule = false
	list := BuildWeekView([]vikunja.Task{task, job}, req).Days[6].Projections
	if len(list) != 1 || list[0].HasDueTime || !list[0].DueAt.Equal(sunday[0].DueAt) {
		t.Fatalf("Week list should retain Sunday's date-only repeat and skip conditional jobs: %+v", list)
	}
}

func TestScheduleMonthlyJobProjectsFromStartInBothViews(t *testing.T) {
	t.Parallel()
	req := scheduleRequest()
	req.Now = time.Date(2026, time.January, 31, 9, 0, 0, 0, time.UTC)
	req.Containing = time.Date(2026, time.March, 3, 12, 0, 0, 0, time.UTC)
	job := recurringJobAt(req.Now.Add(14*time.Hour), 0, 1)
	job.ID = 1

	// Jan 31 at 23:00 plus one calendar month normalizes to Mar 3.
	// The one-hour session ends at midnight and is due an hour later.
	grid := BuildWeekView([]vikunja.Task{job}, req).Days[1].Projections
	req.Schedule = false
	list := BuildWeekView([]vikunja.Task{job}, req).Days[2].Projections
	if len(grid) != 1 || len(list) != 1 || !list[0].StartAt.Equal(grid[0].StartAt) ||
		!list[0].EndAt.Equal(grid[0].EndAt) || !list[0].DueAt.Equal(grid[0].DueAt) {
		t.Fatalf("grid and list disagree for the same monthly session: %+v, %+v", grid, list)
	}
}

func TestScheduleRetainsValidDaysWhenASessionCannotBeProjected(t *testing.T) {
	t.Parallel()
	req := scheduleRequest()
	job := recurringJobAt(req.Now, recurrenceDaySeconds, 0)
	job.ID, job.EndDate = 1, job.StartDate
	other := vikunja.Task{ID: 2, DueDate: req.Now, RepeatAfter: recurrenceDaySeconds}
	for _, grid := range []bool{true, false} {
		req.Schedule = grid
		view := BuildWeekView([]vikunja.Task{job, other}, req)
		if view.IsComplete || view.Issue == nil || view.Issue.Code != ListIssueProjectionUnavailable {
			t.Fatalf("missing projection warning for schedule=%v", grid)
		}
		got := view.Days[3].Projections
		if len(got) != 1 || got[0].Source.Task.ID != other.ID {
			t.Fatalf("valid occurrence lost for schedule=%v", grid)
		}
	}
}

func TestScheduleSkipsDistantCyclesWithoutLosingLocalDates(t *testing.T) {
	t.Parallel()
	req := scheduleRequest()
	location, err := time.LoadLocation("Europe/Kyiv")
	if err != nil {
		t.Fatal(err)
	}
	req.Location, req.Timezone = location, location.String()
	req.Containing = req.Now.AddDate(8, 0, 0)
	task := vikunja.Task{ID: 1, RepeatAfter: 86400, Labels: labels(dateOnlyLabel),
		DueDate: time.Date(2001, time.June, 9, 23, 59, 59, 0, location).UTC()}
	view := BuildWeekView([]vikunja.Task{task}, req)
	if !view.IsComplete || len(view.Days) != 7 {
		t.Fatal("old source made the whole week unavailable")
	}
	for _, day := range view.Days {
		if len(day.Projections) != 1 || day.Projections[0].DueAt.In(location).Format(time.DateTime) !=
			day.Date.Format(time.DateOnly)+" 23:59:59" {
			t.Fatalf("wrong local forecast on %s", day.Date)
		}
	}
}

func TestScheduleKeepsRecordedWorkWhenForecastTimeDoesNotExist(t *testing.T) {
	t.Parallel()
	location, err := time.LoadLocation("Europe/Kyiv")
	if err != nil {
		t.Fatal(err)
	}
	req := scheduleRequest()
	req.Location, req.Timezone = location, location.String()
	req.Now = time.Date(2026, time.March, 28, 1, 0, 0, 0, location)
	due := time.Date(2026, time.March, 28, 3, 30, 0, 0, location)
	view := BuildWeekView([]vikunja.Task{
		{ID: 1, DueDate: due, Labels: labels(fixedDueTimeLabel),
			RepeatAfter: 86400, RepeatMode: vikunja.RepeatModeFromCompletion},
		{ID: 2, DueDate: due.AddDate(0, 0, 1).Add(2 * time.Hour), Done: true},
	}, req)
	if view.IsComplete || view.Issue == nil || view.Issue.Code != ListIssueProjectionUnavailable {
		t.Fatalf("missing local time should give a forecast warning, got %+v", view.Issue)
	}
	assertTaskIDs(t, view.Days[5].Items, 1)
	assertTaskIDs(t, view.Days[6].Items, 2)
	if len(view.Days[6].Projections) != 0 {
		t.Fatal("invented a forecast in the DST gap")
	}
}

func BenchmarkScheduleDistantWeek(b *testing.B) {
	req := scheduleRequest()
	req.Containing = req.Now.AddDate(8, 0, 0)
	tasks := make([]vikunja.Task, 100)
	for i := range tasks {
		tasks[i] = vikunja.Task{ID: int64(i + 1), RepeatAfter: 86400, Labels: labels(dateOnlyLabel),
			DueDate: time.Date(2026, time.December, 16, 23, 59, 59, 0, time.UTC)}
	}
	b.ReportAllocs()
	for b.Loop() {
		if result := BuildWeekView(tasks, req); !result.IsComplete || len(result.Days[0].Projections) != len(tasks) {
			b.Fatal("incomplete projection")
		}
	}
}

func BenchmarkScheduleWeek(b *testing.B) {
	req := scheduleRequest()
	tasks := make([]vikunja.Task, 1000)
	for i := range tasks {
		tasks[i] = vikunja.Task{ID: int64(i + 1), StartDate: req.Now, EndDate: req.Now.Add(time.Hour),
			DueDate: req.Now.Add(2 * time.Hour), Labels: labels(jobLabel), RepeatAfter: 86400}
	}
	for _, variant := range []string{"ledger", "schedule"} {
		b.Run(variant, func(b *testing.B) {
			req.Schedule = variant == "schedule"
			b.ReportAllocs()
			for b.Loop() {
				if result := BuildWeekView(tasks, req); !result.IsComplete || len(result.Days[6].Projections) != len(tasks) {
					b.Fatal("incomplete week")
				}
			}
		})
	}
}
