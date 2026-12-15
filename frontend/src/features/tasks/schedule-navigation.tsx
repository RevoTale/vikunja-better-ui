import { CalendarDays, ChevronLeft, ChevronRight, List } from "lucide-react";
import { useEffect, useRef } from "react";
import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "./segmented-control";
import type { WeekData, WeekPageProps } from "./use-week-data";
import { formatDayDate, formatDayName, formatWeekRange } from "./week-date-format";
import { shiftLocalDate, type WeekSearch } from "./week-search";

type Props = WeekPageProps & {
  week: WeekData["week"];
  today: string | undefined;
  failed: boolean;
};

export function ScheduleNavigation({ search, setSearch, week, today, failed }: Props) {
  const selected = search.week ?? today;
  const single = search.view === "day";
  const list = search.view === "list";
  const requested = useRequestedTodayScroll(list, today, week);
  const shift = (delta: number) => {
    requested.current = false;
    if (selected)
      setSearch({ ...search, week: shiftLocalDate(selected, delta * (single ? 1 : 7)) });
  };
  const showToday = () => {
    if (list && week?.days.some((day) => day.date === today)) {
      scrollToToday();
      return;
    }
    requested.current = list;
    const { week: _week, ...filters } = search;
    setSearch(filters);
  };
  const range = week ? formatWeekRange(week.startsOn, week.endsOn) : "";
  const title =
    single && selected ? `${formatDayName(selected)}, ${formatDayDate(selected)}` : range;
  return (
    <header className="sc-header">
      <div className="sc-title">
        <h1 id="page-title" className="page-title">
          Schedule
        </h1>
        <div aria-live="polite">
          {title || (!failed && <LoadingPlaceholder className="h-3 w-28 max-w-full" />)}
        </div>
      </div>
      <nav className="sc-nav" aria-label="Schedule navigation">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            aria-label={single ? "Previous day" : "Previous week"}
            disabled={!selected}
            onClick={() => shift(-1)}
          >
            <ChevronLeft />
          </Button>
          <Button variant="outline" disabled={!today} onClick={showToday}>
            Today
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label={single ? "Next day" : "Next week"}
            disabled={!selected}
            onClick={() => shift(1)}
          >
            <ChevronRight />
          </Button>
        </div>
        <SegmentedControl<NonNullable<WeekSearch["view"]>>
          compact
          label="Schedule view"
          options={[
            ["day", "Day"],
            ["schedule", "Week", CalendarDays],
            ["list", "Week list", List],
          ]}
          value={search.view ?? "schedule"}
          onChange={(view) => setSearch({ ...search, view })}
        />
      </nav>
    </header>
  );
}

function scrollToToday(): void {
  document.getElementById("week-today")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// Only the explicit Today action in Week list may scroll after another week's data arrives.
function useRequestedTodayScroll(list: boolean, today: string | undefined, week: WeekData["week"]) {
  const requested = useRef(false);
  useEffect(() => {
    if (!list) requested.current = false;
    if (!requested.current || !today || !week?.days.some((day) => day.date === today)) return;
    const frame = requestAnimationFrame(() => {
      requested.current = false;
      scrollToToday();
    });
    return () => cancelAnimationFrame(frame);
  }, [list, today, week]);
  return requested;
}
