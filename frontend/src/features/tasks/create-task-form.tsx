import { type FormEvent, useEffect, useState } from "react";
import { LoadFailure } from "@/components/load-failure";
import { FieldError } from "@/components/ui/field";
import type { ProjectsQuery, TaskPriority } from "@/graphql/graphql";
import { useTwelveHourTime } from "@/lib/time-format-context";
import { graphQLErrorMessage } from "@/lib/user-error";
import { createStorageRows } from "./create-storage-rows";
import { TaskTypeFields } from "./create-type-fields";
import { taskTypeLabel } from "./creation-type";
import { StoragePreview } from "./edit-storage-preview";
import { jobTitlePlaceholder } from "./job-title";
import type { LocalDateTimeParts } from "./local-date-time";
import { creationReminderAnchors } from "./reminder-anchors";
import { ReminderFields } from "./reminder-fields";
import { scheduleFieldLabels } from "./schedule-field-labels";
import { ScheduleShift } from "./schedule-shift";
import { TaskBackLink } from "./task-back-link";
import {
  type ChangeTaskCreationField,
  defaultTaskCreationValues,
  type TaskCreationValues,
} from "./task-creation-values";
import { TaskFormActions } from "./task-form-actions";
import { TaskFormLoading } from "./task-form-loading";
import { TaskFormSections } from "./task-form-sections";
import {
  type CreationBaseType,
  hasTaskFormErrors,
  type TaskFormErrors,
  validateTaskForm,
} from "./task-form-validation";
import type { TaskLabel } from "./task-label-options";
import { TaskFrequencyChoice } from "./task-plan-choice";
import { TaskReuseProvider } from "./task-reuse";

type CreateTaskFormProps = {
  error: string;
  returnTo: string;
  onRetry: () => void;
  type: CreationBaseType;
  initialJob: boolean;
  onFrequencyChange: (recurring: boolean) => void;
  projects: ProjectsQuery["projects"]["items"];
  defaultProject: string;
  timezone: string | null | undefined;
  defaultDate: string | undefined;
  initialDate: string | undefined;
  selectedJobStart: LocalDateTimeParts;
  fieldErrors: TaskFormErrors;
  loading: boolean;
  settingsLoading: boolean;
  settingsError: unknown;
  initialLabels?: readonly TaskLabel[];
  initialLabelsLoading?: boolean;
  initialLabelsFailed?: boolean;
  initialPriority?: TaskPriority | undefined;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onFieldErrorsChange: (errors: TaskFormErrors) => void;
};

export function CreateTaskForm(props: CreateTaskFormProps) {
  const { initialLabelsLoading, settingsLoading, settingsError, timezone, defaultDate, projects } =
    props;
  const blocked = Boolean(initialLabelsLoading || props.initialLabelsFailed);
  const [labelsResolved, setLabelsResolved] = useState(!blocked);
  useEffect(() => {
    if (!blocked) setLabelsResolved(true);
  }, [blocked]);
  if ((labelsResolved || !blocked) && timezone && defaultDate && projects.length > 0) {
    return <ReadyCreateTaskForm {...props} timezone={timezone} defaultDate={defaultDate} />;
  }
  return (
    <>
      <TaskBackLink returnTo={props.returnTo} className="mb-4" disabled={props.loading} />
      <CreationHeading
        label={taskTypeLabel(props.type, props.initialJob)}
        error=""
        invalid={false}
      />
      {initialLabelsLoading || settingsLoading ? (
        <TaskFormLoading mode="create" />
      ) : settingsError ? (
        <LoadFailure className="mt-6" onRetry={props.onRetry}>
          {graphQLErrorMessage(settingsError, "Task settings could not be loaded.")}
        </LoadFailure>
      ) : (
        <p className="mt-6" role="alert">
          {!timezone || !defaultDate
            ? "Configure a valid timezone in Vikunja before creating tasks."
            : "No accessible Vikunja project is available. Create or grant access to a project first."}
        </p>
      )}
    </>
  );
}

function CreationHeading({
  label,
  error,
  invalid,
}: {
  label: string;
  error: string;
  invalid: boolean;
}) {
  return (
    <>
      <h1 className="page-title">New {label}</h1>
      {error ? (
        <div
          className="mt-5 rounded-md border border-destructive/40 bg-destructive/5 p-3"
          role="alert"
        >
          <FieldError>{error}</FieldError>
        </div>
      ) : null}
      <p className="min-h-5 text-sm text-destructive" role="status">
        {invalid ? "Check the highlighted fields below." : ""}
      </p>
    </>
  );
}

function ReadyCreateTaskForm({
  returnTo,
  error,
  onFrequencyChange,
  type,
  initialJob,
  projects,
  defaultProject,
  timezone,
  defaultDate,
  initialDate,
  selectedJobStart,
  fieldErrors,
  loading,
  initialLabels = [],
  initialPriority = "UNSET",
  onSubmit,
  onFieldErrorsChange,
}: CreateTaskFormProps & { timezone: string; defaultDate: string }) {
  const use12Hours = useTwelveHourTime();
  const [labelsPending, setLabelsPending] = useState(false);
  const [values, setValues] = useState(() =>
    defaultTaskCreationValues({
      job: initialJob,
      priority: initialPriority,
      projectId: defaultProject,
      today: defaultDate,
      date: initialDate,
      jobStart: selectedJobStart,
    }),
  );
  const changeField: ChangeTaskCreationField = (field, value) => {
    setValues((current) => ({ ...current, [field]: value }));
  };

  const label = taskTypeLabel(type, values.job);
  return (
    <>
      <TaskBackLink returnTo={returnTo} className="mb-4" disabled={loading || labelsPending} />
      <CreationHeading label={label} error={error} invalid={hasTaskFormErrors(fieldErrors)} />
      <form
        className="mt-6 grid min-w-0 grid-cols-1 gap-5"
        onSubmit={(event) => {
          if (labelsPending) event.preventDefault();
          else onSubmit(event);
        }}
        onInput={(event) => {
          if (hasTaskFormErrors(fieldErrors)) {
            onFieldErrorsChange(validateTaskForm(type, new FormData(event.currentTarget)));
          }
        }}
        noValidate
      >
        <TaskFrequencyChoice recurring={type === "recurring"} onChange={onFrequencyChange} />
        <TaskReuseProvider job={values.job} recurring={type === "recurring"}>
          <TaskFormSections
            initialLabels={initialLabels}
            onLabelsPending={setLabelsPending}
            disabled={loading}
            projects={projects}
            errors={fieldErrors}
            type={type}
            titlePlaceholder={jobTitlePlaceholder(
              { date: values.startDate, time: values.startTime },
              use12Hours,
            )}
            values={values}
            onFieldChange={changeField}
          >
            <TaskTypeFields
              type={type}
              errors={fieldErrors}
              defaultDate={defaultDate}
              values={values}
              onFieldChange={changeField}
            />
            <CreationShift
              values={values}
              changeField={changeField}
              timezone={timezone}
              recurring={type === "recurring"}
            />
            <ReminderFields
              timezone={timezone}
              anchors={creationReminderAnchors(values, type === "recurring")}
            />
          </TaskFormSections>
        </TaskReuseProvider>
        <TaskFormActions
          returnTo={returnTo}
          label={loading ? "Creating…" : `Create ${label}`}
          busy={loading || labelsPending}
        />
        <StoragePreview
          timezone={timezone}
          disabled={loading || labelsPending}
          readRows={(form) => createStorageRows(new FormData(form), type, timezone)}
        />
      </form>
    </>
  );
}

function CreationShift({
  values,
  changeField,
  timezone,
  recurring,
}: {
  values: TaskCreationValues;
  changeField: ChangeTaskCreationField;
  timezone: string;
  recurring: boolean;
}) {
  const dateField = recurring ? "firstDueDate" : "dueDate";
  const dueDate = values[dateField];
  if (!values.job && !dueDate) return null;
  const fields = values.job
    ? { start: `${values.startDate}T${values.startTime}` }
    : { due: `${dueDate}${values.dueTime ? `T${values.dueTime}` : ""}` };
  return (
    <ScheduleShift
      timezone={timezone}
      fields={fields}
      labels={
        recurring && !values.job
          ? { ...scheduleFieldLabels(false), due: "First due date" }
          : scheduleFieldLabels(!values.job)
      }
      onChange={(next) => {
        if (values.job && next.start) {
          changeField("startDate", next.start.slice(0, 10));
          changeField("startTime", next.start.slice(11));
        } else if (next.due) {
          changeField(dateField, next.due.slice(0, 10));
          changeField("dueTime", next.due.slice(11));
        }
      }}
    />
  );
}
