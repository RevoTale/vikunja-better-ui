import { LoadingPlaceholder } from "@/components/loading-placeholder";

export function TaskFormLoading({ mode }: { mode: "create" | "edit" }) {
  return (
    <div className={mode === "create" ? "mt-6 grid gap-5" : "mt-5 grid gap-5"} role="status">
      <span className="sr-only">
        {mode === "create" ? "Loading creation form" : "Loading task editor"}
      </span>
      <LoadingPlaceholder className="h-11 w-full" />
      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:p-5">
        <LoadingPlaceholder className="my-2 h-4 w-16" />
        <FieldPlaceholder />
        <LoadingPlaceholder className="my-2 h-4 w-24" />
        <div className="grid gap-5 sm:grid-cols-2">
          <FieldPlaceholder />
          <FieldPlaceholder />
        </div>
        <LoadingPlaceholder className="my-3 h-5 w-40" />
      </div>
      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:p-5">
        <LoadingPlaceholder className="my-2 h-4 w-16" />
        <FieldPlaceholder />
      </div>
    </div>
  );
}

function FieldPlaceholder() {
  return (
    <div className="grid gap-2">
      <LoadingPlaceholder className="h-4 w-20" />
      <LoadingPlaceholder className="h-11 w-full" />
    </div>
  );
}
