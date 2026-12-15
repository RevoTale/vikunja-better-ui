import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { useTwelveHourTime } from "@/lib/time-format-context";
import { cn } from "@/lib/utils";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function ScheduleLoading({ single }: { single: boolean }) {
  const twelve = useTwelveHourTime();
  return (
    <div
      role="status"
      aria-label="Loading schedule"
      className={cn("sc-grid", single && "sc-single", twelve && "sc-twelve")}
    >
      <div className="sc-dates" aria-hidden="true">
        {days.map((day) => (
          <div key={day}>
            <LoadingPlaceholder className="my-auto h-2 w-5" />
            <b>
              <LoadingPlaceholder className="h-[1lh] rounded-full" />
            </b>
          </div>
        ))}
      </div>
      <div className="sc-row sc-hours h-[30rem]" aria-hidden="true">
        <div className="sc-axis flex flex-col items-end gap-10 pt-1 pr-2">
          {days.map((day) => (
            <LoadingPlaceholder key={day} className="h-2 w-7" />
          ))}
        </div>
        {(single ? ["day"] : days).map((day) => (
          <div className="sc-column space-y-1 px-1" key={day}>
            <LoadingPlaceholder className="h-16" />
            <LoadingPlaceholder className="h-32" />
            <LoadingPlaceholder className="h-10" />
            <LoadingPlaceholder className="h-24" />
            <LoadingPlaceholder className="h-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
