import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { Button } from "@/components/ui/button";
import { activityChartLayout } from "./activity-charts";
import { ActivityLayout, ActivitySnapshotTime } from "./activity-layout";
import { activityOnTimeLayout } from "./activity-on-time-chart";
import { type AllTimeActivityView, activityDataStatus } from "./activity-view-model";
import { AllTimeActivityCharts } from "./all-time-activity-charts";
import { type ActivitySource, useAllTimeActivitySource } from "./use-activity-source";

export function AllTimeActivityPage() {
  const source = useAllTimeActivitySource();
  return (
    <ActivityLayout source={source} allTime>
      <AllTimeBody source={source} />
    </ActivityLayout>
  );
}

function AllTimeBody({ source }: { source: ActivitySource<AllTimeActivityView> }) {
  const { value: activity, valueSource, loading, updating, error, reload } = source;
  if (loading && !activity) {
    return <AllTimeLoading />;
  }
  if (error && !activity) {
    return (
      <div role="alert" className="space-y-3">
        <p>
          {source.denied
            ? "Your token does not permit viewing this activity."
            : "All-time activity is temporarily unavailable."}
        </p>
        <Button variant="outline" disabled={loading} onClick={reload}>
          Retry
        </Button>
      </div>
    );
  }
  if (!activity) return <p>Public all-time activity is not enabled.</p>;
  return (
    <>
      {error && activity ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>Activity could not be refreshed. Previously loaded data remains visible.</p>
          <Button variant="outline" size="sm" onClick={reload}>
            Retry
          </Button>
        </div>
      ) : null}
      <AllTimeActivityCharts activity={activity} filterable={valueSource === "private"} />
      <footer className="text-sm text-muted-foreground">
        <p>{activity.timezone} · Monday-start weeks. Current week is partial.</p>
        <p>
          {activityDataStatus(valueSource, updating || error)}
          {valueSource === "public" ? " Reload after expiry for newer data." : ""}
        </p>
        <ActivitySnapshotTime generatedAt={activity.generatedAt} timezone={activity.timezone} />
        <p>
          {valueSource === "public" && "Anonymous completion facts only. "}
          Skips and unfinished tasks are excluded. Deleted tasks and missing recurrence history
          cannot be recovered.
        </p>
      </footer>
    </>
  );
}

function AllTimeLoading() {
  return (
    <div role="status" aria-label="Loading all-time activity" className="space-y-6">
      <LoadingPlaceholder className="h-32 sm:h-24" />
      <div className="min-h-20 sm:min-h-10" />
      <LoadingPlaceholder className={activityOnTimeLayout} />
      <LoadingPlaceholder className={activityChartLayout.daily} />
      <LoadingPlaceholder className={activityChartLayout.priority} />
    </div>
  );
}
