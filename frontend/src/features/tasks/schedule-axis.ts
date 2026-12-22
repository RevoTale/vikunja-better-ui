import { displayEnd, sessionHeader } from "./schedule-layout";
import type { LaneBlock } from "./schedule-model";

type Span = Pick<LaneBlock, "start" | "end" | "marker" | "layer"> &
  Partial<Pick<LaneBlock, "status" | "kind">>;
const pixelsPerMinute = 50 / 60;
const dayEnd = 24 * 60;
const gapHeight = 8;

function occupied(items: Span[], full: boolean) {
  const bands: Span[] = full ? [{ start: 0, end: dayEnd }] : [];
  for (const item of [...items].sort((a, b) => a.start - b.start)) {
    const last = bands.at(-1);
    const end = displayEnd(item);
    if (last && (item.start - last.end) * pixelsPerMinute <= gapHeight) {
      last.end = Math.max(last.end, end);
    } else {
      bands.push({ start: item.start, end });
    }
  }
  return bands;
}

function timeLabel(minute: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

function isTick(minute: number, start: number) {
  if (minute >= dayEnd) return false;
  return minute === start || (minute % 60 === 0 && minute - start >= 25);
}

export function markerRows(count: number, single: boolean, plan = false) {
  const paired = single && count === 2;
  return { paired, rows: paired ? 1 : count, stride: count === 1 && single && !plan ? 28 : 48 };
}

// Reserve the tallest stack across days, not the sum. A deadline at the
// start of a session goes below its title, still labelled with its due time.
function collectRows(items: Span[], single: boolean) {
  const titles = new Map<number, number>();
  const nested = new Set<number>();
  const boundaries = new Set<number>();
  const stacks = new Map<number, number>();
  for (const item of items) {
    const { start, end, layer, marker } = item;
    boundaries.add(start);
    const time = start + (layer?.shift ?? 0);
    if (layer?.inset || marker?.inset) nested.add(time);
    if (marker) {
      const { rows, stride } = markerRows(marker.count, single, item.kind === "plan");
      stacks.set(start, Math.max(stacks.get(start) ?? 0, rows * stride + (marker.inset ? 5 : 0)));
    } else {
      titles.set(time, Math.max(titles.get(time) ?? 0, sessionHeader(item).height));
      boundaries.add(end);
    }
  }
  return { titles, nested, boundaries, stacks };
}

function reservations(items: Span[], single: boolean) {
  const { titles, nested, boundaries, stacks } = collectRows(items, single);
  let titleEnd = 0;
  let stackEnd = 0;
  const markerTops = new Map<number, number>();
  function position(minute: number, top: number) {
    const title = titles.get(minute);
    let y = title || boundaries.has(minute) || minute % 60 === 0 ? Math.max(top, stackEnd) : top;
    if (nested.has(minute)) y = Math.max(y, titleEnd);
    if (title) titleEnd = Math.max(titleEnd, y + title);
    const size = stacks.get(minute);
    if (size) {
      const markerTop = Math.max(y, titleEnd);
      markerTops.set(minute, markerTop);
      stackEnd = markerTop + size;
    }
    return y;
  }
  return { position, markerTops, bottom: () => stackEnd };
}

// Compress only shared gaps, so simultaneous work stays aligned across every day.
export function scheduleAxis(items: Span[], full: boolean, single = true) {
  const space = reservations(items, single);
  const bands = occupied(items, full);
  const ticks: { top: number; text: string; afterGap: boolean }[] = [];
  const labeled = new Set<number>();
  const positions = new Float64Array(dayEnd + 1);
  let height = 0;
  let previous = 0;
  for (const { start, end } of bands) {
    if (height > 0) {
      for (let i = previous; i < start; i++) {
        positions[i] = height + (gapHeight * (i - previous)) / (start - previous);
      }
      height += gapHeight;
    }
    const limit = Math.min(end, dayEnd);
    for (let minute = start; minute < limit; minute++) {
      const natural = height + (minute - start) * pixelsPerMinute;
      const top = space.position(minute, natural);
      height += top - natural;
      positions[minute] = top;
      if (isTick(minute, start)) {
        labeled.add(minute);
        ticks.push({ top, text: timeLabel(minute), afterGap: minute === start && height > 0 });
      }
    }
    height = Math.max(height + (end - start) * pixelsPerMinute, space.bottom());
    positions[limit] = height;
    previous = end;
  }
  const start = bands[0]?.start ?? 0;
  return {
    ticks,
    labeled,
    markerTops: space.markerTops,
    height,
    start,
    end: previous,
    offset: (minute: number) => positions[minute] ?? height,
  };
}
