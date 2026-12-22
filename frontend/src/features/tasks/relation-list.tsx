import { Link } from "@tanstack/react-router";
import { Check, Circle, Search, Unlink } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { RelatedTaskFieldsFragment } from "@/graphql/graphql";
import { SegmentedControl } from "./segmented-control";

export type RelationListProps = {
  items: RelatedTaskFieldsFragment[];
  returnTo: string;
  pending: boolean;
  canEdit: boolean;
  onRemove: (task: RelatedTaskFieldsFragment, button: HTMLButtonElement) => void;
};

export function RelationRows({
  items,
  returnTo,
  pending,
  canEdit,
  onRemove,
  showId,
}: RelationListProps & { showId: boolean }) {
  return (
    <ul className="divide-y">
      {items.map((task) => (
        <li key={task.id} className="flex min-h-11 items-center gap-2 py-1">
          {task.isDone ? (
            <Check aria-label="Completed" role="img" className="size-4 shrink-0" />
          ) : (
            <Circle
              role="img"
              aria-label="Incomplete"
              className="size-4 shrink-0 text-muted-foreground"
            />
          )}
          <Link
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm underline-offset-4 hover:underline wrap-anywhere"
            to="/tasks/$taskId"
            params={{ taskId: task.id }}
            search={{ returnTo }}
          >
            <span className="min-w-0 flex-1">{task.title}</span>
            {showId && (
              <span className="text-xs text-muted-foreground tabular-nums">#{task.id}</span>
            )}
          </Link>
          {canEdit && (
            <Button
              variant="ghost"
              size="icon"
              className="size-11 shrink-0"
              disabled={pending}
              aria-label={`Unlink ${task.title}${showId ? ` #${task.id}` : ""}`}
              onClick={(event) => onRemove(task, event.currentTarget)}
            >
              <Unlink className="size-4" />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

const filters = [
  ["all", "All"],
  ["open", "Open"],
  ["done", "Done"],
] as const;

export function RelationBrowser({ items, ...actions }: RelationListProps) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState<(typeof filters)[number][0]>("all");
  const list = useRef<HTMLDivElement>(null);
  const query = text.trim().toLowerCase();
  const exactId = /^#\d+$/.test(query) ? query.slice(1) : null;
  const matches = items.filter((task) => {
    if (status === "open" && task.isDone) return false;
    if (status === "done" && !task.isDone) return false;
    if (exactId !== null) return task.id === exactId;
    return !query || task.id === query || task.title.toLowerCase().includes(query);
  });
  return (
    <>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"
        />
        <Input
          type="search"
          className="h-10 pl-9"
          aria-label="Search by title or ID"
          placeholder="Search by title or ID"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            list.current?.scrollTo(0, 0);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label="Status"
          options={filters}
          value={status}
          onChange={(next) => {
            setStatus(next);
            list.current?.scrollTo(0, 0);
          }}
        />
        <DialogDescription role="status" className="tabular-nums">
          {matches.length} of {items.length}
        </DialogDescription>
      </div>
      <div ref={list} className="min-h-16 flex-1 overflow-y-auto overscroll-contain border-t">
        {matches.length ? (
          <RelationRows items={matches} showId {...actions} />
        ) : (
          <p className="py-6 text-center text-muted-foreground">No matching tasks.</p>
        )}
      </div>
    </>
  );
}
