import type { CompletionOutcome } from "@/graphql/graphql";

type TaskState = {
  completionOutcome: CompletionOutcome | null;
  isDone: boolean;
  isOverdue: boolean;
};

export function taskStatus(task: TaskState) {
  if (task.completionOutcome === "SKIPPED") return "Skipped";
  if (task.isDone) return "Completed";
  if (task.isOverdue) return "Overdue";
  return "Open";
}

export function outcomeTimeLabel(task: TaskState) {
  return taskStatus(task) === "Skipped" ? "Skipped at" : "Completed at";
}
