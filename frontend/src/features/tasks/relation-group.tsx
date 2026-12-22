import { ChevronRight } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { RelationBrowser, type RelationListProps, RelationRows } from "./relation-list";
import type { RelationRemoval } from "./relation-removal";

const previewLimit = 5;

export function RelationGroup({
  title,
  items,
  onAdd,
  notice,
  onRemove,
  ...actions
}: Omit<RelationListProps, "onRemove"> & {
  onRemove: (request: Omit<RelationRemoval, "kind">) => void;
  title: "Parent tasks" | "Subtasks" | "Related tasks";
  notice: ReactNode;
  onAdd?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const requestRemoval: RelationListProps["onRemove"] = (task, button) => {
    onRemove({
      task,
      finalFocus: () => (button.isConnected ? button : (popup.current ?? heading.current)),
    });
  };
  const completed = items.filter((task) => task.isDone);
  const compact = title !== "Parent tasks" && items.length > previewLimit;
  const ordered = compact ? [...items.filter((task) => !task.isDone), ...completed] : items;
  const preview = compact ? ordered.slice(0, previewLimit) : items;
  const hidden = items.length - preview.length;
  const showIds = compact || new Set(items.map((item) => item.title)).size < items.length;
  const noun = hidden === 1 ? title.slice(0, -1) : title;
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="section-title">
          {title}{" "}
          <span className="text-sm font-normal text-muted-foreground">
            {completed.length}/{items.length}
          </span>
        </h2>
        {actions.canEdit && onAdd ? (
          <Button
            variant="ghost"
            size="sm"
            className="min-h-11"
            disabled={actions.pending}
            onClick={onAdd}
          >
            Link {title === "Subtasks" ? "subtask" : "task"}
          </Button>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">None linked.</p>
      ) : (
        <RelationRows items={preview} showId={showIds} onRemove={requestRemoval} {...actions} />
      )}
      <Dialog>
        {hidden > 0 && (
          <DialogTrigger
            render={<Button variant="outline" className="min-h-11" />}
            aria-label={`Show ${hidden} more ${noun.toLowerCase()}`}
          >
            Show {hidden} more
            <ChevronRight aria-hidden="true" />
          </DialogTrigger>
        )}
        <DialogContent
          ref={popup}
          finalFocus={hidden > 0 ? true : heading}
          className="flex h-[min(38rem,calc(100dvh-2rem))] flex-col gap-3 overflow-y-auto sm:max-w-xl"
        >
          <DialogTitle className="pr-9 text-lg">{title}</DialogTitle>
          {notice}
          <RelationBrowser items={ordered} onRemove={requestRemoval} {...actions} />
        </DialogContent>
      </Dialog>
    </section>
  );
}
