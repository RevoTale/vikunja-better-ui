import { useQuery } from "@apollo/client/react";
import { useEffect, useRef } from "react";
import { ProjectsDocument, SessionDocument, WeekDocument } from "@/graphql/graphql";
import { graphQLErrorMessage } from "@/lib/user-error";
import { currentDateInTimeZone } from "./local-date-time";
import { useTaskRefreshFeedback } from "./use-task-refresh-feedback";
import type { WeekSearch } from "./week-search";

export type WeekPageProps = {
  search: WeekSearch;
  setSearch: (next: WeekSearch) => void | Promise<void>;
};
export type WeekData = ReturnType<typeof useWeekData>;

type WeekAnchor = { start: string; end: string; date: string | null };
export function useWeekData(search: WeekSearch) {
  const session = useQuery(SessionDocument);
  const projects = useQuery(ProjectsDocument);
  const schedule = search.view !== "list";
  const timezone = session.data?.session.vikunjaUser?.timezone;
  const anchor = useRef<WeekAnchor | undefined>(undefined);
  const containing = scheduleAnchor(search, timezone, anchor.current);
  const query = useQuery(WeekDocument, {
    variables: {
      input: {
        ...(schedule && { schedule: true }),
        containing,
        projectId: search.project === "all" ? null : search.project,
      },
    },
    fetchPolicy: "cache-and-network",
    notifyOnNetworkStatusChange: true,
    pollInterval: schedule ? 60000 : 0,
    skipPollAttempt: () => document.hidden,
  });
  const week = query.data?.week;
  useEffect(() => {
    if (week) anchor.current = { start: week.startsOn, end: week.endsOn, date: containing };
  }, [week, containing]);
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
    failed: (!week && query.error) || (!timezone && session.error),
    timezone,
    session: session.data?.session,
    sessionError: session.error,
    projectError: projects.error,
    refetch: query.refetch,
    retry() {
      if (session.error) void session.refetch().catch(() => undefined);
      if (projects.error) void projects.refetch().catch(() => undefined);
      if (query.error && !week) void query.refetch().catch(() => undefined);
    },
    loading: query.loading || (session.loading && !session.data),
    projectOptions: [
      { value: "all", label: "All projects" },
      ...(projects.data?.projects.items.map(({ id, title }) => ({ value: id, label: title })) ??
        []),
    ],
  };
}

// Keep the original query key while paging within its seven returned dates.
// A null key follows the server's current week, so never reuse it across rollover.
function scheduleAnchor(
  { week: selected, view }: WeekSearch,
  timezone: string | undefined,
  previous?: WeekAnchor,
) {
  if (
    view === "list" ||
    !selected ||
    !previous ||
    selected < previous.start ||
    selected > previous.end
  )
    return selected ?? null;
  if (previous.date) return previous.date;
  const today = timezone && currentDateInTimeZone(timezone);
  return today && today >= previous.start && today <= previous.end ? null : selected;
}
