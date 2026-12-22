import { useQuery } from "@apollo/client/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { LoadFailure } from "@/components/load-failure";
import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { Button } from "@/components/ui/button";
import { SessionDocument } from "@/graphql/graphql";
import { type DaySearch, navigateDaySearch } from "./day-search";
import { FutureDayPage } from "./future-day-page";
import { TaskListLoading } from "./task-list-loading";
import { TaskListPage } from "./task-list-page";
import { useCalendarToday } from "./use-calendar-today";

export function TodayPage({
  search,
  setSearch,
}: {
  search: DaySearch;
  setSearch: (next: DaySearch) => void;
}) {
  const { data, error, refetch } = useQuery(SessionDocument);
  const retrySession = () => void refetch().catch(() => undefined);
  const timezone = data?.session.vikunjaUser?.timezone;
  const today = useCalendarToday(timezone);
  const navigate = (offset: number | null) => {
    const next = navigateDaySearch(search, timezone, offset);
    if (next) setSearch(next);
  };
  const navigation = (
    <nav aria-label="Day navigation" className="mt-4 flex gap-2">
      <Button variant="outline" disabled={!today} onClick={() => navigate(-1)}>
        <ChevronLeft aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Previous day</span>
      </Button>
      <Button variant="outline" onClick={() => navigate(null)}>
        Today
      </Button>
      <Button variant="outline" disabled={!today} onClick={() => navigate(1)}>
        <span className="sr-only sm:not-sr-only">Next day</span>
        <ChevronRight aria-hidden="true" />
      </Button>
    </nav>
  );
  if (search.date && !today) {
    return (
      <div className="mx-auto w-full max-w-5xl">
        <LoadingPlaceholder className="page-title h-[1lh] w-40" />
        <LoadingPlaceholder className="mt-1 h-10 w-full max-w-md sm:h-5" />
        {navigation}
        {error ? (
          <LoadFailure onRetry={retrySession}>Timezone could not be loaded.</LoadFailure>
        ) : (
          <>
            <div
              className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:max-w-2xl sm:flex-wrap"
              aria-hidden="true"
            >
              <LoadingPlaceholder className="h-11 sm:h-9 sm:w-48" />
              <LoadingPlaceholder className="h-11 sm:h-9 sm:w-48" />
              <LoadingPlaceholder className="col-span-2 h-11 sm:h-9 sm:w-48" />
            </div>
            <div className="mt-4 sm:mt-6">
              <TaskListLoading />
            </div>
          </>
        )}
      </div>
    );
  }
  if (search.date && search.date !== today) {
    return (
      <FutureDayPage
        search={search}
        date={search.date}
        setSearch={setSearch}
        navigation={navigation}
        session={data}
        sessionError={error}
        retrySession={retrySession}
      />
    );
  }
  return (
    <TaskListPage
      title="Today"
      description="Finish today. Earlier unfinished plans and deadlines stay visible."
      scope="TODAY"
      search={search}
      setSearch={setSearch}
      navigation={navigation}
    />
  );
}
