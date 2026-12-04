import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import {
  ProjectsDocument,
  SessionDocument,
  TaskLabelsDocument,
  type TaskPriority,
} from "@/graphql/graphql";
import { CreateTaskForm } from "./create-task-form";
import { CreationLabelWarningPanel, CreationRepairPanel } from "./creation-outcome";
import { taskTypeLabel } from "./creation-type";
import { DraftImagesContext } from "./description-images";
import { defaultJobStart } from "./job-title";
import { currentDateInTimeZone } from "./local-date-time";
import { TaskBackLink } from "./task-back-link";
import {
  type CreationBaseType,
  type CreationType,
  hasTaskFormErrors,
} from "./task-form-validation";
import { isInternalTaskLabel } from "./task-label-options";
import { useCreatedDescription } from "./use-created-description";
import { useCreatedTaskResult } from "./use-created-task-result";
import { useTaskCreation } from "./use-task-creation";

export function CreateTaskPage({
  type,
  returnTo,
  date: initialDate,
  project: initialProjectID,
  label: initialLabelID,
  priority: initialPriority,
}: {
  type: CreationType;
  returnTo: string;
  date?: string;
  project?: string;
  label?: string;
  priority?: TaskPriority;
}) {
  const { csrfToken, ...settings } = useCreationSettings(
    initialProjectID,
    initialDate,
    initialLabelID,
  );
  const result = useCreatedTaskResult(csrfToken, returnTo);
  const { error, setError, labelWarning, repairInfo, repairing, continueRepair } = result;
  const [baseType, setBaseType] = useState<CreationBaseType>(type === "job" ? "one-time" : type);
  const images = useCreatedDescription(csrfToken, result.acceptCreated, result.openTask);
  const { loading, fieldErrors, setFieldErrors, submit } = useTaskCreation(
    baseType,
    csrfToken,
    images.prepare,
    setError,
  );

  if (repairInfo)
    return (
      <CreationRepairPanel
        repairInfo={repairInfo}
        error={error}
        repairing={repairing}
        continueRepair={continueRepair}
      />
    );
  if (images.taskId) return <DescriptionProgress images={images} />;
  if (labelWarning)
    return <CreationLabelWarningPanel labelWarning={labelWarning} returnTo={returnTo} />;

  return (
    <section className="mx-auto max-w-2xl">
      <TaskBackLink returnTo={returnTo} className="mb-4" />
      <h1 className="font-serif text-3xl font-semibold">New {taskTypeLabel(baseType)}</h1>
      {error ? (
        <div
          className="mt-5 rounded-md border border-destructive/40 bg-destructive/5 p-3"
          role="alert"
        >
          <FieldError>{error}</FieldError>
        </div>
      ) : null}
      <p className="min-h-5 text-sm text-destructive" role="status">
        {hasTaskFormErrors(fieldErrors) ? "Check the highlighted fields below." : ""}
      </p>
      <DraftImagesContext.Provider value={images.files}>
        <CreateTaskForm
          key={`${initialDate ?? ""}:${initialProjectID ?? ""}:${initialLabelID ?? ""}:${initialPriority ?? ""}`}
          type={baseType}
          onFrequencyChange={(recurring) => {
            setError("");
            setFieldErrors({});
            setBaseType(recurring ? "recurring" : "one-time");
          }}
          initialJob={type === "job"}
          {...settings}
          initialDate={initialDate}
          initialPriority={initialPriority}
          fieldErrors={fieldErrors}
          loading={loading}
          onSubmit={submit}
          onFieldErrorsChange={setFieldErrors}
        />
      </DraftImagesContext.Provider>
    </section>
  );
}

function useCreationSettings(
  initialProjectID: string | undefined,
  initialDate: string | undefined,
  initialLabelID: string | undefined,
) {
  const {
    data: sessionData,
    loading: sessionLoading,
    error: sessionError,
  } = useQuery(SessionDocument);
  const {
    data: projectData,
    loading: projectsLoading,
    error: projectsError,
  } = useQuery(ProjectsDocument);
  const {
    data: labelsData,
    loading: labelsLoading,
    error: labelsError,
  } = useQuery(TaskLabelsDocument, {
    skip: !initialLabelID,
    fetchPolicy: "cache-and-network",
  });
  const initialLabels = (labelsData?.taskLabels ?? []).filter(
    (label) => label.id === initialLabelID && !isInternalTaskLabel(label.title),
  );
  const projects = projectData?.projects.items ?? [];
  const timezone = sessionData?.session.vikunjaUser?.timezone;
  const defaultDate = timezone ? currentDateInTimeZone(timezone) : undefined;
  const selectedJobStart = defaultJobStart(initialDate ?? defaultDate ?? "");
  const defaultProject = String(
    projects.find((project) => String(project.id) === initialProjectID)?.id ??
      projects.find((project) => project.isDefault)?.id ??
      projects[0]?.id ??
      "",
  );

  return {
    projects,
    timezone,
    defaultDate,
    selectedJobStart,
    defaultProject,
    csrfToken: sessionData?.session.csrfToken,
    settingsLoading: sessionLoading || projectsLoading,
    settingsError: sessionError ?? projectsError,
    initialLabels,
    initialLabelsLoading: Boolean(initialLabelID && labelsLoading && !labelsData && !labelsError),
  };
}

function DescriptionProgress({ images }: { images: ReturnType<typeof useCreatedDescription> }) {
  return (
    <section>
      <h1>Task created</h1>
      <a href={`/tasks/${images.taskId}`} target="_blank" rel="noreferrer">
        Open task #{images.taskId}
      </a>
      {images.busy && <p role="status">Saving description images…</p>}
      {images.error && <p role="alert">{images.error}</p>}
      {!images.busy && images.error && (
        <Button type="button" onClick={() => void images.finish()}>
          {images.uncertain
            ? "I checked the task attachments; retry upload"
            : "Retry saving description"}
        </Button>
      )}
    </section>
  );
}
