import { type MouseEvent, type PointerEvent, useRef } from "react";
import { shiftLocalDate } from "./week-search";

type Drag = { id: number; x: number; y: number; date: string; horizontal: boolean };

export function useDaySwipe(date: string | undefined, onDate: (next: string) => void) {
  const drag = useRef<Drag | undefined>(undefined);
  const swiped = useRef(false);
  function start(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary) {
      cancel(e);
      return;
    }
    swiped.current = false;
    if (!date || e.button !== 0 || e.pointerType === "mouse") return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, date, horizontal: false };
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.25) {
        drag.current = undefined;
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      d.horizontal = true;
      swiped.current = true;
    }
    e.currentTarget.style.setProperty("--drag", `${Math.max(-100, Math.min(100, dx))}px`);
  }
  function cancel(e: PointerEvent<HTMLDivElement>) {
    drag.current = undefined;
    e.currentTarget.style.removeProperty("--drag");
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    cancel(e);
    if (!d?.horizontal || d.date !== date || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const target = e.currentTarget;
    if (Math.abs(dx) < Math.min(72, target.clientWidth * 0.16)) return;
    const step = dx < 0 ? 1 : -1;
    onDate(shiftLocalDate(d.date, step));
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      target.animate(
        [
          { transform: `translateX(${step * 30}%)`, opacity: 0.65 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 180, easing: "ease-out" },
      );
    }
  }
  function click(e: MouseEvent) {
    if (swiped.current && e.detail > 0) {
      e.preventDefault();
      e.stopPropagation();
    }
    swiped.current = false;
  }
  return {
    onPointerDown: start,
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: cancel,
    onClickCapture: click,
  };
}
