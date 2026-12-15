import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { AppShell } from "@/features/auth/app-shell";
import { displayTimestamp } from "@/lib/time-format";
import { useTwelveHourTime } from "@/lib/time-format-context";
import { cn } from "@/lib/utils";
import { activitySubtitle } from "./activity-view-model";
import { readPublicAvailability } from "./public-activity-client";
import { PublicPageFooter } from "./public-page-footer";
import type { ActivitySource } from "./use-activity-source";

export function ActivityLayout({
  source,
  allTime = false,
  children,
}: {
  source: Pick<ActivitySource, "authenticated" | "valueSource" | "updating">;
  allTime?: boolean;
  children: ReactNode;
}) {
  const { authenticated } = source;
  const availability = authenticated ? null : readPublicAvailability();
  const showOther =
    authenticated || (allTime ? availability?.activityEnabled : availability?.allTimeEnabled);
  const content = (
    <>
      <header className="flex items-center gap-3">
        {!authenticated && <BrandMark className="size-9" />}
        <div>
          <h1 className={authenticated ? "page-title" : "font-serif text-2xl font-semibold"}>
            {allTime ? "All-time activity" : "Activity"}
          </h1>
          <p role="status" className="text-sm text-muted-foreground">
            {activitySubtitle(source, allTime ? "Weekly history" : "Last 14 days")}
          </p>
        </div>
      </header>
      <nav
        aria-label="Activity navigation"
        className={cn("flex flex-wrap gap-x-4 gap-y-2 text-sm", authenticated && "lg:hidden")}
      >
        {!authenticated && (
          <Link to="/" className="underline underline-offset-4">
            About Better Vikunja
          </Link>
        )}
        {showOther && (
          <Link
            to={allTime ? "/activity" : "/all-time-activity"}
            className="underline underline-offset-4"
          >
            {allTime ? "Last 14 days" : "All-time activity"}
          </Link>
        )}
      </nav>
      {children}
    </>
  );
  if (authenticated) return <AppShell mainClassName="max-w-3xl space-y-6">{content}</AppShell>;
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      {content}
      <PublicPageFooter />
    </main>
  );
}

export function ActivitySnapshotTime({
  generatedAt,
  timezone,
}: {
  generatedAt: string;
  timezone: string;
}) {
  const use12Hours = useTwelveHourTime();
  return (
    <p>
      Snapshot:{" "}
      <time dateTime={generatedAt}>{displayTimestamp(generatedAt, use12Hours, timezone)}</time>
    </p>
  );
}
