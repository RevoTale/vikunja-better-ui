import { CircleHelp } from "lucide-react";
import { type CSSProperties, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useTwelveHourTime } from "@/lib/time-format-context";
import { cn } from "@/lib/utils";
import { markerRows, scheduleAxis } from "./schedule-axis";
import { clockText, ScheduleBlock } from "./schedule-block";
import type { ColorKey, LaneBlock, localClock, ScheduleDay } from "./schedule-model";
import { useDaySwipe } from "./use-day-swipe";
import { formatDayDate, formatDayName } from "./week-date-format";
import "./schedule.css";

export function ScheduleLegend({ days }: { days: ScheduleDay[] }) {
  const colors = new Map<string, ColorKey>();
  for (const day of days) {
    for (const { color } of [...day.hours, ...day.anytime, ...day.flexible])
      colors.set(color.name + color.color, color);
  }
  return (
    <Popover>
      <PopoverTrigger
        aria-label="Colors and symbols"
        render={<Button variant="ghost" size="sm" className="sc-help" />}
      >
        <CircleHelp />
        <span>Colors and symbols</span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[70svh] w-[min(20rem,90vw)] overflow-y-auto p-4 data-closed:hidden"
      >
        <PopoverTitle>Colors and symbols</PopoverTitle>
        <p className="text-xs text-muted-foreground">
          First colored label A–Z, otherwise the project.
        </p>
        <div className="flex flex-wrap gap-2">
          {[...colors].map(([key, c]) => (
            <span className="flex items-center gap-1.5 text-xs wrap-anywhere" key={key}>
              <span className="size-3 shrink-0 rounded-sm" style={{ background: c.color }} />
              {c.name}
            </span>
          ))}
        </div>
        <ul className="space-y-1 border-t pt-2 text-sm">
          <li>Inset blocks overlap in time. Open a block for its exact hours.</li>
          <li>✓ Completed · ↷ Skipped</li>
          <li>⚑ Deadline in amber · ! Missed plan or overdue</li>
          <li>◇ Planned finish · The deadline may be later.</li>
          <li>Markers inside a session can share a time without reserving it.</li>
          <li>Dashed lines mark shortened gaps. Full hours shows all 24 hours.</li>
          <li>◌ Computed · fixed schedule</li>
          <li>↻ From completion</li>
          <li>≈ Conditional · assumes completion at session end or task due time</li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}

type Props = {
  full: boolean;
  days: ScheduleDay[];
  current: ReturnType<ReturnType<typeof localClock>>;
  dates: string[];
  selected: string | undefined;
  returnTo: string;
  onDate: (date: string) => void;
};

function deadlineLayout(block: LaneBlock, single: boolean) {
  if (!block.marker) return;
  if (block.kind === "plan") return "pair";
  if (single && block.marker.count === 1) return;
  return single && block.marker.count > 2 ? "stack" : "pair";
}

function blockStyle(
  block: LaneBlock,
  axis: ReturnType<typeof scheduleAxis>,
  single: boolean,
): CSSProperties {
  const { offset, markerTops } = axis;
  if (block.marker) {
    const { index, count, inset } = block.marker;
    const { paired, stride } = markerRows(count, single, block.kind === "plan");
    const left = 2 + inset * 13;
    const right = 2 + inset * 5;
    const middle = (left - right) / 2;
    return {
      top: (markerTops.get(block.start) ?? offset(block.start)) + (paired ? 0 : index * stride),
      height: stride - 3,
      left: paired && index === 1 ? `calc(50% + ${middle + 2}px)` : left,
      right: paired && index === 0 ? `calc(50% + ${2 - middle}px)` : right,
    };
  }
  const layer = block.layer;
  const top = offset(block.start + (layer?.shift ?? 0));
  const height = Math.max(24, offset(block.end) - top - 3);
  if (!layer)
    return {
      top,
      height,
      left: `calc(${(100 * block.lane) / block.lanes}% + 2px)`,
      width: `calc(${100 / block.lanes}% - 4px)`,
    };
  return {
    top,
    height,
    left: `${2 + layer.inset * 13}px`,
    right: layer.contained ? 2 + layer.inset * 5 : 2,
    "--shift": `${top - offset(block.start)}px`,
  } as CSSProperties;
}

function LowerGroup({
  days,
  field,
  title,
  returnTo,
}: {
  days: ScheduleDay[];
  field: "anytime" | "flexible";
  title: string;
  returnTo: string;
}) {
  if (!days.some((day) => day[field].length)) return null;
  return (
    <section className="sc-group">
      <h2>{title}</h2>
      <div className="sc-row">
        <div />
        {days.map((day) => (
          <LowerDay key={day.date} day={day} field={field} returnTo={returnTo} />
        ))}
      </div>
    </section>
  );
}

function LowerDay({
  day,
  field,
  returnTo,
}: {
  day: ScheduleDay;
  field: "anytime" | "flexible";
  returnTo: string;
}) {
  const [open, setOpen] = useState(false);
  const items = day[field];
  const limit = field === "flexible" ? 4 : items.length;
  return (
    <div className="sc-stack">
      <div className="text-center text-xs text-muted-foreground">
        {formatDayName(day.date).slice(0, 3)} {Number(day.date.slice(-2))}
      </div>
      {items.slice(0, open ? undefined : limit).map((block) => (
        <ScheduleBlock key={block.key} block={block} returnTo={returnTo} />
      ))}
      {items.length > limit && (
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : `+${items.length - limit} more`}
        </Button>
      )}
    </div>
  );
}

export function ScheduleGrid({ days, current, dates, selected, returnTo, onDate, full }: Props) {
  const single = days.length === 1;
  const swipe = useDaySwipe(selected, onDate);
  const axis = useMemo(
    () =>
      scheduleAxis(
        days.flatMap((day) => day.hours),
        full,
        single,
      ),
    [days, full, single],
  );
  const { start, end, height, ticks, offset, labeled } = axis;
  const twelve = useTwelveHourTime();
  const empty = !days.some((day) => day.hours.length || day.anytime.length || day.flexible.length);
  return (
    <div
      {...(single ? swipe : {})}
      className={cn("sc-grid", single && "sc-single", twelve && "sc-twelve")}
    >
      <div className="sc-dates">
        {dates.map((date) => (
          <button
            key={date}
            type="button"
            aria-current={current?.date === date ? "date" : undefined}
            aria-pressed={single && selected === date}
            aria-label={`${formatDayName(date)} ${formatDayDate(date)}`}
            onClick={() => onDate(date)}
          >
            {formatDayName(date).slice(0, 3)} <b>{Number(date.slice(-2))}</b>
          </button>
        ))}
      </div>
      {empty ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          No tasks for this {single ? "day" : "week"} with these filters.
        </p>
      ) : (
        <>
          {height > 0 && days.some((day) => day.hours.length) && (
            <div className="sc-row sc-hours" style={{ height }}>
              {ticks.map(({ top, text, afterGap }) => (
                <div key={text} className="sc-rule" data-gap={afterGap} style={{ top }} />
              ))}
              <div className="sc-axis">
                {ticks.map(({ top, text }) => (
                  <span key={text} style={{ top }}>
                    {clockText(text, twelve)}
                  </span>
                ))}
              </div>
              {days.map((day) => (
                <div className="sc-column" key={day.date} data-current={current?.date === day.date}>
                  {day.hours.map((b) => (
                    <ScheduleBlock
                      key={b.key}
                      block={b}
                      onTick={
                        labeled.has(b.start) &&
                        !b.layer?.shift &&
                        (!b.marker || axis.markerTops.get(b.start) === offset(b.start))
                      }
                      deadlineLayout={deadlineLayout(b, single)}
                      returnTo={returnTo}
                      style={blockStyle(b, axis, single)}
                    />
                  ))}
                  {current?.date === day.date &&
                    current.minute >= start &&
                    current.minute < end && (
                      <div className="sc-now" style={{ top: offset(current.minute) }} />
                    )}
                </div>
              ))}
            </div>
          )}
          <LowerGroup days={days} field="anytime" title="Anytime" returnTo={returnTo} />
          <LowerGroup days={days} field="flexible" title="Flexible work" returnTo={returnTo} />
        </>
      )}
    </div>
  );
}
