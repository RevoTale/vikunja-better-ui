import { useQuery } from "@apollo/client/react";
import { useLocation } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";
import { LoadFailure } from "@/components/load-failure";
import { DayDocument, type DayQuery, ProjectsDocument, type SessionQuery } from "@/graphql/graphql";
import { graphQLErrorMessage } from "@/lib/user-error";
import type { DaySearch } from "./day-search";
import { CalendarResult, ListSettingsError } from "./list-state";
import { TaskActionFeedback } from "./task-action-feedback";
import { TaskListHeader } from "./task-list-header";
import { TaskListLoading } from "./task-list-loading";
import { useTaskListActions } from "./use-task-list-actions";
import { useTaskRefreshFeedback } from "./use-task-refresh-feedback";
import { formatDayDate, formatDayName } from "./week-date-format";
import { DaySummary, DayTaskRows } from "./week-day-section";

type DayPageProps = {
  search: DaySearch;
  date: string;
  setSearch: (next: DaySearch) => void;
  navigation: ReactNode;
  session: SessionQuery | undefined;
  sessionError: Error | undefined;
  retrySession: () => void;
};

export function FutureDayPage({
  search,
  date,
  setSearch,
  navigation,
  session,
  sessionError,
  retrySession,
}: DayPageProps) {
  const location = useLocation();
  const projects = useQuery(ProjectsDocument);
  const { data, loading, error, refetch } = useQuery(DayDocument, {
    variables: {
      input: {
        date,
        projectId: search.project === "all" ? null : search.project,
        labelId: search.label ?? null,
        priority: search.priority ?? null,
      },
    },
    fetchPolicy: "cache-and-network",
    notifyOnNetworkStatusChange: true,
  });
  const actions = useTaskListActions(session?.session.csrfToken ?? undefined, refetch);
  const view = data?.day.day.date === date ? data.day : undefined;
  useTaskRefreshFeedback({
    refreshing: loading && Boolean(view),
    errorMessage:
      error && view
        ? graphQLErrorMessage(
            error,
            "Day tasks could not be refreshed. Showing previously loaded data.",
          )
        : undefined,
  });
  return (
    <section className="mx-auto w-full max-w-5xl" aria-labelledby="page-title">
      <TaskListHeader
        title={`${formatDayName(date)}, ${formatDayDate(date)}`}
        description="Tasks and forecasts assuming earlier cycles are completed."
        projects={projects.data?.projects.items ?? []}
        supportsLabels
        supportsPriority
        search={search}
        setSearch={setSearch}
        navigation={navigation}
      />
      <div className="mt-4 sm:mt-6" aria-busy={loading}>
        <ListSettingsError
          taskError={error}
          sessionError={sessionError}
          projectError={projects.error}
          message="Day settings could not be loaded."
          onRetry={() => {
            if (sessionError) retrySession();
            if (projects.error) void projects.refetch().catch(() => undefined);
          }}
        />
        <DayContent
          view={view}
          error={error}
          onRetry={() => void refetch().catch(() => undefined)}
          countLoading={loading}
          returnTo={`${location.pathname}${location.searchStr}`}
          completingTaskID={actions.completingTaskID}
          onComplete={actions.markDone}
          createProjectID={search.project === "all" ? undefined : search.project}
        />
      </div>
      <TaskActionFeedback actions={actions} />
    </section>
  );
}

function DayContent({
  view,
  error,
  onRetry,
  ...props
}: Omit<ComponentProps<typeof DayTaskRows>, "day"> & {
  view: DayQuery["day"] | undefined;
  error: unknown;
  onRetry: () => void;
}) {
  if (!view)
    return error ? (
      <LoadFailure onRetry={onRetry}>Day tasks could not be loaded.</LoadFailure>
    ) : (
      <TaskListLoading />
    );
  return (
    <CalendarResult result={view}>
      <div className="grid gap-2 sm:gap-3" data-slot="week-day" data-date={view.day.date}>
        <DayTaskRows day={view.day} {...props} />
        <DaySummary day={view.day} />
      </div>
    </CalendarResult>
  );
}
