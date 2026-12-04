import { useEffect, useState } from "react";
import type { TaskListQuery } from "@/graphql/graphql";

type TaskPage = TaskListQuery["tasks"];

export function useHistoryPage(
  project: string | undefined,
  requestedPage: number,
  result: TaskPage | undefined,
  loading: boolean,
) {
  const [confirmed, setConfirmed] = useState<{ project: string; page: TaskPage }>();
  useEffect(() => {
    if (project && !loading && result?.isComplete) setConfirmed({ project, page: result });
  }, [project, result, loading]);

  if (!project || !loading || result || confirmed?.project !== project) return undefined;
  return confirmed.page.page !== requestedPage ? confirmed.page : undefined;
}
