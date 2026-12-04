import { Link, useRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { safeReturnTo } from "@/app/route-search";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function TaskBackLink({ returnTo, className }: { returnTo: string; className?: string }) {
  const router = useRouter();
  const url = new URL(safeReturnTo(returnTo), window.location.origin);
  return (
    <Link
      to={url.pathname}
      search={router.options.parseSearch(url.search)}
      className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "px-0", className)}
    >
      <ArrowLeft /> Back
    </Link>
  );
}
