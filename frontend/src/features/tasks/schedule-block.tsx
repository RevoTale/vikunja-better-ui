import { Link } from "@tanstack/react-router";
import type { CSSProperties } from "react";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useTwelveHourTime } from "@/lib/time-format-context";
import { cn } from "@/lib/utils";
import { recurrenceHint } from "./recurrence-hint";
import { sessionHeader } from "./schedule-layout";
import type { Block } from "./schedule-model";

export function clockText(text: string, twelve: boolean) {
  if (!twelve) return text;
  return text.replace(
    /(\d\d):(\d\d)/g,
    (_, h: string, m: string) =>
      `${String(Number(h) % 12 || 12)}:${m}${Number(h) % 24 < 12 ? " AM" : " PM"}`,
  );
}

export function ScheduleBlock({
  block,
  returnTo,
  style,
  onTick,
  deadlineLayout,
}: {
  block: Block;
  returnTo: string;
  style?: CSSProperties;
  onTick?: boolean;
  deadlineLayout?: "stack" | "pair" | undefined;
}) {
  const { task, color, symbol, status, caption, kind } = block;
  const twelve = useTwelveHourTime();
  const text = clockText(caption, twelve);
  const header = kind === "session" ? sessionHeader(block) : undefined;
  const compact = kind === "deadline" || kind === "plan" || header?.compact;
  const showStatus = header?.showStatus ?? ["Missed plan", "Overdue", "Skipped"].includes(status);
  const deadline = kind === "plan" && block.deadline ? clockText(block.deadline, twelve) : "";
  const label = [task.title, text, deadline, status, color.name].filter(Boolean).join(" · ");
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "sc-block",
          !!block.layer?.inset && "sc-inset",
          !!block.layer?.shift && "sc-shifted",
        )}
        data-kind={kind}
        data-layout={deadlineLayout}
        data-tall={header?.tall}
        data-status={status}
        style={{ ...style, "--tint": color.color } as CSSProperties}
        aria-label={label}
      >
        <span className="sc-name">
          {kind === "deadline" && <i>⚑</i>}
          {kind === "plan" && <i>◇</i>}
          {symbol && <i>{symbol}</i>}
          {compact && !onTick && !deadlineLayout && (
            <time>{text.replace("Due ", "").split("–")[0]}</time>
          )}
          <strong>{task.title}</strong>
        </span>
        {deadlineLayout && (
          <small>
            {text.replace(/^(Due|Plan) /, "")}
            {deadline && <span> · {deadline}</span>}
          </small>
        )}
        {text && !compact && <small>{text}</small>}
        {!compact && showStatus && <small>{status}</small>}
      </PopoverTrigger>
      <PopoverContent className="max-w-[90vw] p-4">
        <ScheduleDetails block={block} returnTo={returnTo} text={text} />
      </PopoverContent>
    </Popover>
  );
}

function ScheduleDetails({
  block,
  returnTo,
  text,
}: {
  block: Block;
  returnTo: string;
  text: string;
}) {
  const { task, status, color, symbol } = block;
  const twelve = useTwelveHourTime();
  const forecast = status === "Conditional" || status === "Computed";
  const hint = !forecast && recurrenceHint(task, twelve);
  return (
    <>
      <PopoverTitle className="wrap-anywhere">{task.title}</PopoverTitle>
      <div className="text-sm">
        {text} {symbol} {status}
      </div>
      {block.deadline && <p className="text-sm">{clockText(block.deadline, twelve)}</p>}
      <p className="text-xs text-muted-foreground wrap-anywhere">
        {color.name} · {task.project.title}
      </p>
      {status === "Conditional" && (
        <p className="text-xs">
          Assumes on-time completion. Timing updates when the task is renewed.
        </p>
      )}
      {hint && <p className="text-xs">{hint}</p>}
      {forecast && (
        <p className="text-xs">Read-only forecast. Changes to the source affect the series.</p>
      )}
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        search={{ returnTo }}
        className="font-medium underline underline-offset-4"
      >
        {forecast ? "Open series" : "Open task"}
      </Link>
    </>
  );
}
