import type { WeekQuery, WeekTaskFragment } from "@/graphql/graphql";
import { visibleTaskLabels } from "./visible-task-labels";

type Day = WeekQuery["week"]["days"][number];
type Forecast = Day["projections"][number];
export type ColorKey = { name: string; color: string };
type Layer = { inset: number; shift: number; contained: boolean };
export type Block = {
  layer?: Layer;
  task: WeekTaskFragment;
  key: string;
  status: string;
  symbol: string;
  color: ColorKey;
  start: number;
  end: number;
  caption: string;
  deadline?: string;
  sort: number;
  kind: "session" | "deadline" | "anytime" | "flexible";
};
export type LaneBlock = Block & {
  lane: number;
  lanes: number;
};
export type ScheduleDay = { date: string; hours: LaneBlock[]; anytime: Block[]; flexible: Block[] };

export function colorFor(task: Pick<WeekTaskFragment, "labels" | "project">): ColorKey {
  const [label] = visibleTaskLabels(task.labels)
    .map((item) => ({
      ...item,
      title: item.title.trim(),
      hex: item.hexColor?.replace(/^#/, "") ?? "",
    }))
    .filter((item) => item.title && /^[0-9a-f]{6}$/i.test(item.hex))
    .sort((a, b) => {
      const x = a.title.toLowerCase(),
        y = b.title.toLowerCase();
      return x === y ? Number(a.id) - Number(b.id) : x < y ? -1 : 1;
    });
  if (label) return { name: label.title, color: `#${label.hex}` };
  return {
    name: `${task.project.title} · project`,
    color: `hsl(${(Number(task.project.id) * 137) % 360} 65% 50%)`,
  };
}

function state(task: WeekTaskFragment, projection: Forecast | undefined, now: number) {
  if (projection)
    return task.recurrenceRule?.mode === "FROM_COMPLETION"
      ? (["Conditional", "≈"] as const)
      : (["Computed", "◌"] as const);
  if (task.completionOutcome === "SKIPPED") return ["Skipped", "↷"] as const;
  if (task.isDone) return ["Completed", "✓"] as const;
  if (task.dueAt && Date.parse(task.dueAt) < now) return ["Overdue", "!"] as const;
  if (task.kind !== "JOB" && task.endAt && Date.parse(task.endAt) < now)
    return ["Missed plan", "!"] as const;
  if (task.recurrenceRule?.mode === "FROM_COMPLETION") return ["From completion", "↻"] as const;
  return ["Scheduled", ""] as const;
}

export function localClock(timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return (value: string | null) => {
    if (!value) return;
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(value)).map((p) => [p.type, p.value]),
    );
    return {
      date: [parts["year"], parts["month"], parts["day"]].join("-"),
      minute: Number(parts["hour"]) * 60 + Number(parts["minute"]),
      time: `${parts["hour"]}:${parts["minute"]}`,
    };
  };
}
type Clock = ReturnType<typeof localClock>;

function session(base: Block, date: string, clock: Clock, startAt: string, endAt: string) {
  const start = clock(startAt),
    end = clock(endAt);
  if (!start || !end) return;
  base.start = start.date < date ? 0 : start.minute;
  base.end = end.date > date ? 1440 : Math.max(base.start + 1, end.minute);
  base.kind = "session";
  base.caption = `${start.date < date ? "00:00" : start.time}–${end.date > date ? "24:00" : end.time}`;
}

function blocks(
  task: WeekTaskFragment,
  forecast: Forecast | undefined,
  date: string,
  clock: Clock,
  now: number,
): Block[] {
  const { startAt, endAt, dueAt } = forecast ?? task;
  const [status, symbol] = state(task, forecast, now);
  const base: Block = {
    task,
    key: `${task.id}-${forecast?.dueAt ?? "live"}`,
    status,
    symbol,
    color: colorFor(task),
    start: 0,
    end: 0,
    caption: "",
    sort: Date.parse(endAt ?? dueAt ?? ""),
    kind: "anytime",
  };
  if (task.kind === "JOB" && startAt && endAt) {
    session(base, date, clock, startAt, endAt);
    const due = clock(dueAt);
    if (due) base.deadline = due.date === date ? `Due ${due.time}` : endLabel(due, true, true);
    return [base];
  }
  return unbooked(base, date, clock, forecast ?? task);
}

function unbooked(
  base: Block,
  date: string,
  clock: Clock,
  { dueAt, endAt, startAt, hasDueTime }: Forecast | WeekTaskFragment,
) {
  const due = clock(dueAt),
    finish = clock(endAt),
    start = clock(startAt);
  const timed = hasDueTime && due?.date === date;
  const last = due ?? finish;
  const first = start ?? finish;
  const flexible = first && last && first.date !== last.date;
  const result: Block[] = [];
  if (timed && due)
    result.push({
      ...base,
      key: `${base.key}-deadline`,
      kind: "deadline",
      start: due.minute,
      end: due.minute,
      caption: `Due ${due.time}`,
    });
  if (flexible || !timed) {
    base.kind = flexible ? "flexible" : "anytime";
    const notes = windowNotes(date, start, finish);
    if (last && flexible) notes.push(endLabel(last, !!due, hasDueTime));
    base.caption = notes.join(" · ");
    result.push(base);
  }
  return result;
}

function windowNotes(date: string, start: ReturnType<Clock>, finish: ReturnType<Clock>) {
  const notes = [];
  if (start?.date === date && start.time !== "00:00") notes.push(`From ${start.time}`);
  if (finish?.date === date && finish.time !== "23:59") notes.push(`Plan ${finish.time}`);
  return notes;
}

function endLabel(last: { date: string; time: string }, due: boolean, timed: boolean) {
  return (due ? "Due " : "Plan ") + last.date.slice(5) + (timed ? ` ${last.time}` : "");
}

// Short items need room for a readable target, including the last minute of the day.
export function displayEnd(item: Pick<Block, "start" | "end">) {
  return Math.max(item.end, item.start + 30);
}

// Only layer sessions if every header can keep a full line. A close or
// simultaneous start gets a short lead-in at its real start time.
function layerSessions(group: LaneBlock[]) {
  const active: LaneBlock[] = [];
  const layers: Layer[] = [];
  let nextTitle = 0;
  for (const item of group) {
    if (item.kind !== "session") return;
    while (active.length && (active.at(-1)?.end ?? 0) <= item.start) active.pop();
    if (!active.length && item !== group[0]) return;
    const shift = Math.max(0, nextTitle - item.start);
    if (active.length >= 4 || (shift && item.end - item.start - shift < 30)) return;
    layers.push({ inset: active.length, shift, contained: item.end <= (active.at(-1)?.end ?? 0) });
    nextTitle = item.start + shift + 30;
    active.push(item);
  }
  return layers;
}

export function layout(input: Block[]): LaneBlock[] {
  const ordered = input.sort((a, b) => a.start - b.start || b.end - a.end);
  const result: LaneBlock[] = [];
  let group: LaneBlock[] = [];
  let ends: number[] = [];
  let until = -1;
  function close() {
    const layers = group.length > 1 ? layerSessions(group) : undefined;
    for (const [index, item] of group.entries()) {
      item.lanes = ends.length;
      const layer = layers?.[index];
      if (layer) item.layer = layer;
    }
    group = [];
    ends = [];
  }
  for (const item of ordered) {
    if (item.start >= until) close();
    const index = ends.findIndex((end) => end <= item.start);
    const lane = index < 0 ? ends.length : index;
    ends[lane] = displayEnd(item);
    until = Math.max(until, ends[lane]);
    const block = { ...item, lane, lanes: 1 };
    group.push(block);
    result.push(block);
  }
  close();
  return result;
}

export function scheduleDay(
  day: Day,
  clock: Clock,
  now: number,
  regular: boolean,
  hide: boolean,
): ScheduleDay {
  const rows: Block[] = [];
  function add(task: WeekTaskFragment, projection?: Forecast) {
    if (hide && task.completionOutcome === "COMPLETED") return;
    if (
      regular &&
      !task.recurrenceRule &&
      !task.labels.some((l) => l.title === "vbu:recurrence-history")
    )
      return;
    rows.push(...blocks(task, projection, day.date, clock, now));
  }
  for (const task of day.tasks) add(task);
  for (const projection of day.projections) add(projection.sourceTask, projection);
  const sorted = rows.sort((a, b) => a.sort - b.sort || a.task.title.localeCompare(b.task.title));
  return {
    date: day.date,
    hours: layout(sorted.filter((b) => b.kind === "session" || b.kind === "deadline")),
    anytime: sorted.filter((b) => b.kind === "anytime"),
    flexible: sorted.filter((b) => b.kind === "flexible"),
  };
}
