import type { WeekQuery } from "@/graphql/graphql";
import { CalendarResult, IssueList } from "./list-state";
import { TaskListLoading } from "./task-list-loading";
import type { TaskItem } from "./task-row";
import { groupCurrentWeekDays } from "./week-day-groups";
import { WeekDaySection } from "./week-day-section";

type WeekContentProps = {
  dataLoaded: boolean;
  loading: boolean;
  week: WeekQuery["week"] | undefined;
  returnTo: string;
  completingTaskID: string | undefined;
  onComplete: (task: TaskItem) => void;
  today: string | undefined;
  createProjectID: string | undefined;
};

export function WeekContent({
  dataLoaded,
  loading,
  week,
  returnTo,
  completingTaskID,
  onComplete,
  today,
  createProjectID,
}: WeekContentProps) {
  if (loading && !dataLoaded) return <TaskListLoading />;
  if (!week) return <IssueList issues={[]} />;

  const currentWeek = today ? groupCurrentWeekDays(week.days, today) : undefined;

  return (
    <div className="overflow-hidden rounded-lg border">
      <CalendarResult result={week}>
        {currentWeek ? (
          <>
            {currentWeek.earlier.map((day) => (
              <WeekDaySection
                countLoading={loading}
                key={day.date}
                day={day}
                returnTo={returnTo}
                completingTaskID={completingTaskID}
                onComplete={onComplete}
                isToday={false}
                headingLevel={2}
                createProjectID={createProjectID}
              />
            ))}
            <WeekDaySection
              countLoading={loading}
              day={currentWeek.today}
              returnTo={returnTo}
              completingTaskID={completingTaskID}
              onComplete={onComplete}
              isToday
              headingLevel={3}
              createProjectID={createProjectID}
            />
            <WeekDayGroup
              countLoading={loading}
              id="week-upcoming"
              title="Upcoming"
              days={currentWeek.upcoming}
              returnTo={returnTo}
              completingTaskID={completingTaskID}
              onComplete={onComplete}
              createProjectID={createProjectID}
            />
          </>
        ) : (
          week.days.map((day) => (
            <WeekDaySection
              countLoading={loading}
              key={day.date}
              day={day}
              returnTo={returnTo}
              completingTaskID={completingTaskID}
              onComplete={onComplete}
              isToday={false}
              headingLevel={2}
              createProjectID={createProjectID}
            />
          ))
        )}
      </CalendarResult>
    </div>
  );
}

function WeekDayGroup({
  countLoading,
  id,
  title,
  days,
  returnTo,
  completingTaskID,
  onComplete,
  createProjectID,
}: {
  countLoading: boolean;
  id: string;
  title: string;
  days: WeekQuery["week"]["days"];
  returnTo: string;
  completingTaskID: string | undefined;
  onComplete: (task: TaskItem) => void;
  createProjectID: string | undefined;
}) {
  if (days.length === 0) return null;

  return (
    <section aria-labelledby={id}>
      <h2
        id={id}
        className="border-t bg-muted/30 px-3 py-2 text-sm font-semibold tracking-tight text-muted-foreground md:px-4"
      >
        {title}
      </h2>
      {days.map((day) => (
        <WeekDaySection
          countLoading={countLoading}
          key={day.date}
          day={day}
          returnTo={returnTo}
          completingTaskID={completingTaskID}
          onComplete={onComplete}
          isToday={false}
          headingLevel={3}
          createProjectID={createProjectID}
        />
      ))}
    </section>
  );
}
