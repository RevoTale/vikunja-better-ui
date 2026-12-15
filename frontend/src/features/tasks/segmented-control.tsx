import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SegmentedControl<Value extends string>({
  label,
  options,
  value,
  onChange,
  compact = false,
  className,
}: {
  label: string;
  options: ReadonlyArray<readonly [Value, string, LucideIcon?]>;
  value: Value;
  onChange: (next: Value) => void;
  compact?: boolean;
  className?: string;
}) {
  return (
    <fieldset
      aria-label={label}
      className={cn("flex min-w-0 gap-1 rounded-lg bg-muted p-1", className)}
    >
      {options.map(([option, text, Icon]) => (
        <Button
          key={option}
          type="button"
          variant={option === value ? "default" : "ghost"}
          className="aria-pressed:hover:bg-primary"
          size={compact ? "sm" : "default"}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {Icon && <Icon aria-hidden="true" />}
          {text}
        </Button>
      ))}
    </fieldset>
  );
}
