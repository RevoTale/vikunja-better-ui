import { useQuery } from "@apollo/client/react";
import { LoadFailure } from "@/components/load-failure";
import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { formatDateTime } from "@/features/tasks/format-date-time";
import { taskStatus } from "@/features/tasks/task-status";
import { TaskDetailsDocument } from "@/graphql/graphql";
import { useTwelveHourTime } from "@/lib/time-format-context";
import { graphQLErrorMessage } from "@/lib/user-error";

export function DiscussionHeader({ taskId }: { taskId: string }) {
  const use12Hours = useTwelveHourTime();
  const { data, loading, error, refetch } = useQuery(TaskDetailsDocument, {
    variables: { id: taskId },
  });
  const task = data?.task;
  return (
    <header>
      <h1 className="page-title">Discussion</h1>
      {task ? (
        <>
          <h2 className="section-title mt-2 wrap-anywhere">{task.title}</h2>
          <p className="text-sm text-muted-foreground">
            {task.project.title} · {taskStatus(task)}
            {task.dueAt
              ? ` · Due ${formatDateTime(task.dueAt, task.hasDueTime, task.timezone, use12Hours)}`
              : ""}
          </p>
        </>
      ) : loading ? (
        <div role="status" aria-label="Loading task context" className="mt-2 space-y-2">
          <LoadingPlaceholder className="h-7 w-2/3" />
          <LoadingPlaceholder className="h-5 w-1/2" />
        </div>
      ) : (
        <p>Task context unavailable.</p>
      )}
      {error ? (
        <LoadFailure className="mt-3" onRetry={() => void refetch().catch(() => undefined)}>
          {graphQLErrorMessage(error, "Task could not be loaded.")}
        </LoadFailure>
      ) : null}
    </header>
  );
}
