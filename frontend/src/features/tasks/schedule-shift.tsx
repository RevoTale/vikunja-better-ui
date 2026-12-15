import { useState } from "react";
import { AppSelect } from "@/components/app-select";
import { DurationInput } from "@/components/duration-input";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { displayLocalTime } from "@/lib/time-format";
import { useTwelveHourTime } from "@/lib/time-format-context";
import { type ScheduleFields, type ScheduleTarget, shiftSchedule } from "./shift-schedule";

function shiftTitle(label: string | undefined) {
  if (!label) return "Shift schedule";
  if (label === "Available from") return "Shift availability";
  if (label === "Due") return "Shift due date";
  return `Shift ${label.toLowerCase()}`;
}

function previewShift(
  fields: ScheduleFields,
  target: ScheduleTarget,
  minutes: number,
  timezone: string,
): { preview?: ScheduleFields; error?: string } {
  try {
    return { preview: shiftSchedule(fields, target, minutes, timezone) };
  } catch (caught) {
    return { error: caught instanceof Error ? caught.message : "The schedule cannot be shifted." };
  }
}

export function ScheduleShift({
  fields,
  labels,
  timezone,
  onChange,
}: {
  fields: ScheduleFields;
  labels: Record<keyof ScheduleFields, string>;
  timezone: string;
  onChange: (fields: ScheduleFields) => void;
}) {
  const [minutes, setMinutes] = useState("60");
  const use12Hours = useTwelveHourTime();
  const [applied, setApplied] = useState(false);
  const [direction, setDirection] = useState<"later" | "earlier">("later");
  const [target, setTarget] = useState<ScheduleTarget>("all");
  const available = (["start", "end", "due"] as const).filter((field) => Boolean(fields[field]));
  const single = available.length === 1 ? available[0] : undefined;
  const effectiveTarget = target === "all" || available.includes(target) ? target : "all";
  const offset = Number(minutes) * (direction === "later" ? 1 : -1);
  const { preview, error } =
    available.length && minutes ? previewShift(fields, effectiveTarget, offset, timezone) : {};
  return (
    <details className="rounded-md border p-3">
      <summary className="cursor-pointer py-2 text-sm font-medium">
        {shiftTitle(single && labels[single])}
      </summary>
      <div className="mt-3 grid gap-3">
        <p className="text-sm text-muted-foreground">
          Preview only — apply to update the date fields.
        </p>
        <div className={available.length > 1 ? "grid gap-3 sm:grid-cols-2" : ""}>
          {available.length > 1 ? (
            <AppSelect
              aria-label="Shift target"
              value={effectiveTarget}
              onValueChange={setTarget}
              options={[
                { value: "all", label: "Whole schedule" },
                ...available.map((value) => ({ value, label: labels[value] })),
              ]}
            />
          ) : null}
          <AppSelect
            aria-label="Shift direction"
            value={direction}
            onValueChange={setDirection}
            options={[
              { value: "later", label: "Later (+)" },
              { value: "earlier", label: "Earlier (−)" },
            ]}
          />
        </div>
        <Field>
          <FieldLabel htmlFor="shift-duration">Shift by</FieldLabel>
          <DurationInput
            id="shift-duration"
            unitLabel="Shift unit"
            name="shiftMinutes"
            value={minutes}
            onChange={(value) => {
              setMinutes(value);
              setApplied(false);
            }}
          />
        </Field>
        <div className="text-sm text-muted-foreground" aria-live="polite">
          {preview ? (
            available
              .filter((field) => effectiveTarget === "all" || effectiveTarget === field)
              .map((field) => (
                <p key={field}>
                  {labels[field]}: {displayLocalTime(fields[field], use12Hours)} →{" "}
                  {displayLocalTime(preview[field], use12Hours)}
                </p>
              ))
          ) : (
            <p>
              {error ||
                (applied
                  ? "Shift applied to date fields."
                  : "Set a date and a duration to preview the shift.")}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!preview}
          onClick={() => {
            if (preview) {
              onChange(preview);
              setMinutes("");
              setApplied(true);
            }
          }}
        >
          Apply shift to fields
        </Button>
      </div>
    </details>
  );
}
