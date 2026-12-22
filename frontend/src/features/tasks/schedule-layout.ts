import type { Block, LaneBlock, Layer } from "./schedule-model";

type Session = Pick<Block, "start" | "end"> & Partial<Pick<Block, "status">>;

export function sessionHeader({ start, end, status }: Session) {
  const duration = end - start;
  const compact = duration < 48;
  const tall = duration >= 90;
  const showStatus = duration >= 70 && ["Missed plan", "Overdue", "Skipped"].includes(status ?? "");
  const lines = 1 + Number(!compact) + Number(tall) + Number(showStatus);
  return { compact, tall, showStatus, height: 10 + 16 * lines };
}

export function compareTasks(a: Block, b: Block) {
  return a.sort - b.sort || a.task.title.localeCompare(b.task.title);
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
    while (active.length && (active.at(-1)?.end ?? 0) <= item.start) active.pop();
    if (!active.length && item !== group[0]) return;
    const shift = Math.max(0, nextTitle - item.start);
    if (active.length >= 3 || (shift && item.end - item.start - shift < 30)) return;
    layers.push({ inset: active.length, shift, contained: item.end <= (active.at(-1)?.end ?? 0) });
    nextTitle = item.start + shift + 30;
    active.push(item);
  }
  return layers;
}

export function layout(input: Block[]): LaneBlock[] {
  const ordered = input.sort((a, b) => a.start - b.start || b.end - a.end || compareTasks(a, b));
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
    if (item.kind === "deadline" || item.kind === "plan") {
      result.push({ ...item, lane: 0, lanes: 1 });
      continue;
    }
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
  placeDeadlines(result);
  return result;
}

// Sessions sort before markers at the same minute. Track the actual end of
// each layer, never the extra pixels reserved for a short tap target.
function placeDeadlines(items: LaneBlock[]) {
  const ends: number[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    if (item.kind === "session") {
      const depth = item.layer?.inset ?? 0;
      ends[depth] = Math.max(ends[depth] ?? 0, item.end);
      continue;
    }
    const inset = activeDepth(ends, item.start);
    const first = i;
    while (items[i + 1]?.start === item.start) i++;
    for (let j = first; j <= i; j++) {
      const marker = items[j];
      if (marker) marker.marker = { inset, index: j - first, count: i - first + 1 };
    }
  }
}

function activeDepth(ends: number[], minute: number) {
  let depth = ends.length;
  while (depth && (ends[depth - 1] ?? 0) <= minute) depth--;
  return depth;
}
