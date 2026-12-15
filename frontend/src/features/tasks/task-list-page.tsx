import { useQuery } from "@apollo/client/react";
import { useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LoadFailure } from "@/components/load-failure";
import {
  type ActiveWorkOrderInput,
  ProjectsDocument,
  SessionDocument,
  TaskListDocument,
  type TaskListQuery,
  type TaskScope,
} from "@/graphql/graphql";
import { graphQLErrorMessage } from "@/lib/user-error";
import { ActiveWorkCount } from "./active-work-count";
import { CompletionTaskList } from "./completion-task-list";
import { emptyListMessage } from "./empty-list-message";
import { type ListSearch, labelScopes, supportsPriorityFilter } from "./list-search";
import { IssueList, ListMessage, ListSettingsError } from "./list-state";
import { LongTermTasks } from "./long-term-tasks";
import type { PlanningPeriod } from "./planning-dates";
import { ProjectTaskGroups } from "./project-task-groups";
import { RecurringGroups } from "./recurring-groups";
import { TaskActionFeedback } from "./task-action-feedback";
import { TaskListHeader } from "./task-list-header";
import { TaskListLoading } from "./task-list-loading";
import { TaskPagination } from "./task-pagination";
import { type TaskItem, TaskRow } from "./task-row";
import { useHistoryPage } from "./use-history-page";
import { useTaskListActions } from "./use-task-list-actions";
import { useTaskRefreshFeedback } from "./use-task-refresh-feedback";

const groupedLists: Partial<Record<TaskScope, typeof LongTermTasks>> = {
  UNSCHEDULED: ProjectTaskGroups,
  LONG_TERM: LongTermTasks,
  RECURRING: RecurringGroups,
};

type TaskListPageProps = {
  activeOrder?: ActiveWorkOrderInput;
  period?: PlanningPeriod;
  navigation?: ReactNode;
  title: string;
  description: string;
  scope: TaskScope;
  search: ListSearch;
  setSearch: (next: ListSearch) => void;
};

export function TaskListPage({
  activeOrder,
  title,
  description,
  scope,
  search,
  setSearch,
  navigation,
  period,
}: TaskListPageProps) {
  const location = useLocation();
  const supportsLabels = labelScopes.has(scope);
  const supportsPriority = supportsPriorityFilter(scope);
  const session = useQuery(SessionDocument);
  const projects = useQuery(ProjectsDocument);
  const { data, loading, error, refetch } = useQuery(TaskListDocument, {
    variables: { input: listInput(scope, search, activeOrder, period) },
    fetchPolicy: "cache-and-network",
    pollInterval: ["TODAY", "ACTIVE", "PERIOD", "RECURRING"].includes(scope) ? 60_000 : 0,
    skipPollAttempt: () => document.visibilityState !== "visible",
    notifyOnNetworkStatusChange: true,
  });
  const actions = useTaskListActions(session.data?.session.csrfToken ?? undefined, refetch);

  const previousHistoryPage = useHistoryPage(
    scope === "HISTORY" ? search.project : undefined,
    search.page,
    error ? undefined : data?.tasks,
    loading,
  );
  const taskPage = data?.tasks ?? previousHistoryPage;
  const returnTo = listReturnURL(location.pathname, location.searchStr, previousHistoryPage?.page);
  useTaskRefreshFeedback({
    refreshing: loading && Boolean(data?.tasks),
    errorMessage:
      error && taskPage
        ? graphQLErrorMessage(
            error,
            "Tasks could not be refreshed. Showing previously loaded data.",
          )
        : undefined,
  });

  return (
    <section className="mx-auto w-full max-w-5xl" aria-labelledby="page-title">
      <TaskListHeader
        navigation={navigation}
        title={title}
        titleSuffix={
          <ActiveWorkCount scope={scope} page={taskPage} loading={loading} error={error} />
        }
        description={description}
        projects={projects.data?.projects.items ?? []}
        supportsLabels={supportsLabels}
        supportsPriority={supportsPriority}
        search={search}
        setSearch={setSearch}
      />
      <HistoryPageStatus
        scope={scope}
        requested={search.page}
        previous={previousHistoryPage?.page}
      />
      <div className="mt-4 sm:mt-6" aria-busy={loading}>
        <ListSettingsError
          taskError={error}
          sessionError={session.error}
          projectError={projects.error}
          message="Task settings could not be loaded."
          onRetry={() => retrySettings(session, projects)}
        />
        <TaskListContent
          emptyMessage={emptyListMessage(scope, search)}
          onRetry={() => void refetch().catch(() => undefined)}
          dataLoaded={Boolean(taskPage)}
          error={error}
          loading={loading}
          scope={scope}
          period={period}
          taskPage={taskPage}
          returnTo={returnTo}
          completingTaskID={actions.completingTaskID}
          onComplete={actions.markDone}
        />
      </div>
      {taskPage?.isComplete && taskPage.totalPages > 0 ? (
        <TaskPagination
          currentPage={taskPage.page}
          totalPages={taskPage.totalPages}
          onPageChange={(page) => setSearch({ ...search, page })}
        />
      ) : null}
      <TaskActionFeedback actions={actions} />
    </section>
  );
}

function retrySettings(...queries: { error?: unknown; refetch: () => Promise<unknown> }[]) {
  for (const query of queries) {
    if (query.error) void query.refetch().catch(() => undefined);
  }
}

function TaskListContent({
  onRetry,
  emptyMessage,
  dataLoaded,
  error,
  loading,
  scope,
  period,
  taskPage,
  returnTo,
  completingTaskID,
  onComplete,
}: {
  onRetry: () => void;
  emptyMessage: string;
  dataLoaded: boolean;
  error: unknown;
  loading: boolean;
  scope: TaskScope;
  period: PlanningPeriod | undefined;
  taskPage: TaskListQuery["tasks"] | undefined;
  returnTo: string;
  completingTaskID: string | undefined;
  onComplete: (task: TaskItem) => void;
}) {
  if (loading && !dataLoaded) return <TaskListLoading />;
  if (error && !taskPage) {
    return (
      <LoadFailure onRetry={onRetry}>
        {graphQLErrorMessage(error, "Tasks could not be loaded.")}
      </LoadFailure>
    );
  }
  if (!taskPage?.isComplete) return <IssueList issues={taskPage?.issues ?? []} />;
  if (taskPage.items.length === 0)
    return (
      <ListMessage>
        {taskPage.totalPages > 0 ? "No tasks remain on this page." : emptyMessage}
      </ListMessage>
    );
  if (scope === "TODAY" || scope === "PERIOD")
    return (
      <CompletionTaskList
        tasks={taskPage.items}
        period={period}
        countLoading={loading}
        returnTo={returnTo}
        completingTaskID={completingTaskID}
        onComplete={onComplete}
      />
    );
  const Group = groupedLists[scope];
  if (Group) {
    return (
      <Group
        countLoading={loading}
        tasks={taskPage.items}
        returnTo={returnTo}
        completingTaskID={completingTaskID}
        onComplete={onComplete}
      />
    );
  }
  return (
    <div className="grid gap-2 sm:gap-3">
      {taskPage.items.map((task) => (
        <TaskRow
          countLoading={loading}
          key={task.id}
          task={task}
          scheduleContext={{ active: scope === "ACTIVE" }}
          returnTo={returnTo}
          completingTaskID={completingTaskID}
          onComplete={onComplete}
        />
      ))}
    </div>
  );
}

function listInput(
  scope: TaskScope,
  search: ListSearch,
  activeOrder: ActiveWorkOrderInput | undefined,
  period: PlanningPeriod | undefined,
) {
  const supportsLabels = labelScopes.has(scope);
  return {
    scope,
    ...(activeOrder ? { activeOrder } : {}),
    ...period,
    page: search.page,
    pageSize: 30,
    projectId: search.project === "all" ? null : search.project,
    ...(supportsLabels && search.label ? { labelId: search.label } : {}),
    ...(supportsPriorityFilter(scope) && search.priority ? { priority: search.priority } : {}),
  };
}

function HistoryPageStatus({
  scope,
  requested,
  previous,
}: {
  scope: TaskScope;
  requested: number;
  previous: number | undefined;
}) {
  if (scope !== "HISTORY") return null;
  return (
    <p className="mt-2 min-h-5 text-sm text-muted-foreground" role="status">
      {previous === undefined ? "" : `Loading page ${requested}. Showing page ${previous}.`}
    </p>
  );
}

function listReturnURL(path: string, search: string, previousPage: number | undefined) {
  if (previousPage === undefined) return path + search;
  const parameters = new URLSearchParams(search);
  parameters.set("page", String(previousPage));
  return `${path}?${parameters}`;
}
