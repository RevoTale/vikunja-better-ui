import { CombinedGraphQLErrors } from "@apollo/client/errors";
import type { CompleteTaskMutation } from "@/graphql/graphql";
import { graphQLErrorMessage, mutationOutcomeUncertain } from "@/lib/user-error";
import type { TaskItem } from "./task-row";

export type TaskRecovery = { capability: string; title: string };

export function recurringActionError(error: unknown, fallback: string) {
  if (
    CombinedGraphQLErrors.is(error) &&
    error.errors.some((item) => item.extensions?.["code"] === "CONFLICT")
  ) {
    return "The occurrence changed. Check the next due date and History before acting.";
  }
  return mutationOutcomeUncertain(error) ? fallback : graphQLErrorMessage(error, fallback);
}

export function completionFeedback(
  task: Pick<TaskItem, "title" | "recurrenceRule">,
  payload: Pick<
    CompleteTaskMutation["completeTask"],
    "status" | "repairCapability" | "undoCapability" | "remainingRepairSteps"
  >,
): {
  notice: string;
  repair?: TaskRecovery;
  undo?: TaskRecovery;
} {
  if (payload.status === "CONFIRMED_REPAIR_REQUIRED") {
    return {
      notice: payload.remainingRepairSteps.includes("COPY_RELATED_LINKS")
        ? "Completion saved in History. Some related links still need repair."
        : "The recurring task renewed, but its due time or History still needs repair.",
      ...(payload.repairCapability
        ? { repair: { capability: payload.repairCapability, title: task.title } }
        : {}),
    };
  }
  if (task.recurrenceRule) return { notice: "Recurring task completed and renewed." };
  return {
    notice: `${task.title} completed.`,
    ...(payload.undoCapability
      ? { undo: { capability: payload.undoCapability, title: task.title } }
      : {}),
  };
}
