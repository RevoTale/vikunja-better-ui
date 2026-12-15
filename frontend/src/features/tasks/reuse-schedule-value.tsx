import { displayDate } from "@/lib/display-date";
import { displayTime } from "@/lib/time-format";
import { useTwelveHourTime } from "@/lib/time-format-context";
import { ReuseValueButton, useTaskReuseValues } from "./task-reuse";

export function ReuseScheduleValue({
  field,
  label,
  disabled = false,
  onApply,
}: {
  field: "dueDate" | "dueTime" | "startDate" | "startTime";
  label: string;
  disabled?: boolean;
  onApply: (value: string) => void;
}) {
  const previous = useTaskReuseValues();
  const value = previous?.[field];
  const twelve = useTwelveHourTime();
  const hint =
    value &&
    (field.endsWith("Date")
      ? displayDate(value)
      : displayTime(new Date(`2000-01-01T${value}Z`), "UTC", twelve));
  return (
    <ReuseValueButton
      label={label}
      value={hint}
      disabled={disabled}
      onApply={() => {
        if (value) onApply(value);
      }}
    />
  );
}
