import type { CreationBaseType } from "./task-form-validation";

export function taskTypeLabel(type: CreationBaseType, timed: boolean): string {
  if (timed) return type === "recurring" ? "recurring timed session" : "timed session";
  return type === "recurring" ? "recurring task" : "one-time task";
}
