import { Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { safeReturnTo } from "@/app/route-search";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function TaskBackLink({
  returnTo,
  taskId,
  cancel = false,
  disabled = false,
  className,
}: {
  returnTo: string;
  taskId?: string | undefined;
  cancel?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const url = new URL(safeReturnTo(returnTo), window.location.origin);
  const destination = taskId
    ? { to: "/tasks/$taskId" as const, params: { taskId }, search: { returnTo } }
    : { to: url.pathname, search: router.options.parseSearch(url.search) };
  return (
    <Link
      {...destination}
      disabled={disabled}
      className={cn(
        cancel
          ? buttonVariants({ variant: "outline" })
          : buttonVariants({ variant: "ghost", size: "sm", className: "px-0" }),
        "min-h-11 aria-disabled:opacity-50",
        className,
      )}
    >
      {cancel ? (
        "Cancel"
      ) : (
        <>
          <ArrowLeft /> {taskId ? "Back to task" : "Back"}
        </>
      )}
    </Link>
  );
}
