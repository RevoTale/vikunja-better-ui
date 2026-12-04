import { useQuery } from "@apollo/client/react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LoadFailure } from "@/components/load-failure";
import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { Button, buttonVariants } from "@/components/ui/button";
import { ProjectsDocument, SessionDocument, TaskDetailsDocument } from "@/graphql/graphql";
import { graphQLErrorMessage } from "@/lib/user-error";
import { EditTaskForm } from "./edit-task-form";
import { TaskFormLoading } from "./task-form-loading";
import { useTaskEditorSave } from "./use-task-editor-save";

export function EditTaskPage({ taskId, returnTo }: { taskId: string; returnTo: string }) {
  const taskQuery = useQuery(TaskDetailsDocument, {
    variables: { id: taskId },
    fetchPolicy: "network-only",
  });
  const projects = useQuery(ProjectsDocument);
  const session = useQuery(SessionDocument);
  const csrfToken = session.data?.session.csrfToken ?? undefined;
  const { error, setError, pending, save } = useTaskEditorSave(taskId, returnTo, csrfToken);
  const [revision, setRevision] = useState(0);
  const [reloading, setReloading] = useState(false);
  const task = taskQuery.data?.task;
  const waiting = (!task && taskQuery.loading) || (!projects.data && projects.loading);
  const failure = (!task && taskQuery.error) || (!projects.data && projects.error);

  async function reload() {
    setReloading(true);
    try {
      await taskQuery.refetch();
      setRevision((value) => value + 1);
      setError("");
    } catch (caught) {
      setError(graphQLErrorMessage(caught, "The task could not be reloaded."));
    } finally {
      setReloading(false);
    }
  }

  function content() {
    if (waiting) return <TaskFormLoading mode="edit" />;
    if (failure) {
      return (
        <LoadFailure
          onRetry={() =>
            void Promise.all([taskQuery.refetch(), projects.refetch()]).catch(() => undefined)
          }
        >
          {graphQLErrorMessage(failure, "Task settings could not be loaded.")}
        </LoadFailure>
      );
    }
    if (!task) return <p className="mt-4">Task not found.</p>;
    if (task.isDone) return <p className="mt-4">Completed tasks and history are read-only.</p>;
    return (
      <EditTaskForm
        key={`${taskId}:${revision}`}
        csrfToken={csrfToken}
        task={task}
        projects={projects.data?.projects.items ?? []}
        pending={pending || reloading}
        onSave={save}
      />
    );
  }

  return (
    <section className="mx-auto max-w-2xl">
      <Link
        to="/tasks/$taskId"
        params={{ taskId }}
        search={{ returnTo }}
        className={buttonVariants({ variant: "ghost" })}
      >
        Cancel
      </Link>
      <h1 className="mt-4 font-serif text-3xl font-semibold">Edit task</h1>
      <EditTaskContext timezone={task?.timezone} waiting={waiting} />
      {content()}
      {error && <EditTaskFailure error={error} reloading={reloading} reload={reload} />}
    </section>
  );
}

function EditTaskContext({
  timezone,
  waiting,
}: {
  timezone: string | undefined;
  waiting: boolean;
}) {
  return (
    <p className="mt-1 min-h-5 text-sm text-muted-foreground">
      {timezone ? (
        <>Timezone {timezone}. Changes are saved only when you select Save changes.</>
      ) : waiting ? (
        <LoadingPlaceholder className="h-5 w-52 max-w-full" />
      ) : null}
    </p>
  );
}

function EditTaskFailure({
  error,
  reloading,
  reload,
}: {
  error: string;
  reloading: boolean;
  reload: () => Promise<void>;
}) {
  return (
    <div className="mt-4" role="alert">
      <p className="text-destructive">{error}</p>
      <Button type="button" variant="outline" disabled={reloading} onClick={() => void reload()}>
        Reload task and discard edits
      </Button>
    </div>
  );
}
