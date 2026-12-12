import { useQuery } from "@apollo/client/react";
import { ProjectsDocument, SessionDocument, WeekDocument } from "@/graphql/graphql";
import { graphQLErrorMessage } from "@/lib/user-error";
import { useTaskRefreshFeedback } from "./use-task-refresh-feedback";
import type { WeekSearch } from "./week-search";

export type WeekPageProps = { search: WeekSearch; setSearch: (next: WeekSearch) => void };

export function useWeekData(search: WeekSearch) {
  const session = useQuery(SessionDocument);
  const projects = useQuery(ProjectsDocument);
  const schedule = Boolean(search.view);
  const query = useQuery(WeekDocument, {
    variables: {
      input: {
        ...(schedule && { schedule: true }),
        containing: search.week ?? null,
        projectId: search.project === "all" ? null : search.project,
      },
    },
    fetchPolicy: "cache-and-network",
    notifyOnNetworkStatusChange: true,
    pollInterval: schedule ? 60000 : 0,
    skipPollAttempt: () => document.hidden,
  });
  const week = query.data?.week;
  const timezone = session.data?.session.vikunjaUser?.timezone;
  useTaskRefreshFeedback({
    refreshing: query.loading && !!week,
    errorMessage:
      query.error && week
        ? graphQLErrorMessage(
            query.error,
            schedule
              ? "Schedule refresh failed. Showing the previous result."
              : "Week tasks could not be refreshed. Showing previously loaded data.",
          )
        : undefined,
  });
  return {
    week,
    failed: (!week && query.error) || (!timezone && session.error) || projects.error,
    timezone,
    session: session.data?.session,
    sessionError: session.error,
    projectError: projects.error,
    error: query.error,
    refetch: query.refetch,
    loading: query.loading || (session.loading && !session.data),
    projectOptions: [
      { value: "all", label: "All projects" },
      ...(projects.data?.projects.items.map(({ id, title }) => ({ value: id, label: title })) ??
        []),
    ],
  };
}
