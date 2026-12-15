import type { TaskScope } from "@/graphql/graphql";
import { type ListSearch, labelScopes, supportsPriorityFilter } from "./list-search";

const empty: Record<TaskScope, string> = {
  TODAY: "Nothing left to finish today.",
  ACTIVE: "No active planning windows. Add a planning window to a task to find it here.",
  RECURRING: "No recurring tasks yet. Choose New recurring task to add your first routine.",
  JOBS: "No open timed sessions. Choose New timed session to plan one.",
  HISTORY: "No history yet. Completed tasks and skipped occurrences will appear here.",
  UNSCHEDULED: "No open tasks without a deadline.",
  LONG_TERM: "No open tasks without a deadline or due more than seven days from now.",
  PERIOD: "Nothing to finish in this period. Choose another period to see more tasks.",
  WEEK: "Nothing left to finish this week.",
  MONTH: "Nothing left to finish this month.",
};

export function emptyListMessage(scope: TaskScope, search: ListSearch): string {
  if (
    search.project !== "all" ||
    (labelScopes.has(scope) && search.label) ||
    (supportsPriorityFilter(scope) && search.priority)
  )
    return "No tasks match these filters.";
  return empty[scope];
}
