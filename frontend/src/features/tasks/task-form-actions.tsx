import { Button } from "@/components/ui/button";
import { TaskBackLink } from "./task-back-link";

export function TaskFormActions({
  returnTo,
  taskId,
  label,
  busy,
  disabled = false,
}: {
  returnTo: string;
  taskId?: string;
  label: string;
  busy: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <Button
        type="submit"
        className="h-auto min-h-11 min-w-0 whitespace-normal"
        disabled={busy || disabled}
      >
        {label}
      </Button>
      <TaskBackLink returnTo={returnTo} taskId={taskId} cancel disabled={busy} />
    </div>
  );
}
