import { displayEnd } from "./schedule-model";

type Span = { start: number; end: number };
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

// Compress only shared gaps, so simultaneous work stays aligned across every day.
export function scheduleAxis(items: Span[], full: boolean) {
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
      const top = height + (minute - start) * pixelsPerMinute;
      positions[minute] = top;
      if (isTick(minute, start)) {
        labeled.add(minute);
        ticks.push({ top, text: timeLabel(minute), afterGap: minute === start && height > 0 });
      }
    }
    height += (end - start) * pixelsPerMinute;
    positions[limit] = height - (end - limit) * pixelsPerMinute;
    previous = end;
  }
  const start = bands[0]?.start ?? 0;
  return {
    ticks,
    labeled,
    height,
    start,
    end: previous,
    offset: (minute: number) => positions[minute] ?? height,
  };
}
