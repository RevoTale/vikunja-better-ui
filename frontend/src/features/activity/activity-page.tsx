import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { Button } from "@/components/ui/button";
import { ActivityCharts, activityChartLayout } from "./activity-charts";
import { ActivityLayout, ActivitySnapshotTime } from "./activity-layout";
import { activityOnTimeLayout } from "./activity-on-time-chart";
import { activityDataStatus } from "./activity-view-model";
import { type ActivitySource, useActivitySource } from "./use-activity-source";

export function ActivityPage() {
  const source = useActivitySource();
  return (
    <ActivityLayout source={source}>
      <ActivityBody source={source} />
    </ActivityLayout>
  );
}

function ActivityBody({ source }: { source: ActivitySource }) {
  const { value: activity, valueSource, loading, updating, error, reload } = source;
  if (loading && !activity) {
    return (
      <div role="status" aria-label="Loading activity" className="space-y-6">
        <LoadingPlaceholder className={activityOnTimeLayout} />
        <LoadingPlaceholder className={activityChartLayout.daily} />
        <LoadingPlaceholder className={activityChartLayout.priority} />
      </div>
    );
  }
  if (error && !activity) {
    return (
      <div role="alert" className="space-y-3">
        <p>
          {source.denied
            ? "Your token does not permit viewing this activity."
            : "Activity is temporarily unavailable."}
        </p>
        <Button variant="outline" disabled={loading} onClick={reload}>
          Retry
        </Button>
      </div>
    );
  }
  if (!activity) return <p>Public activity is not enabled.</p>;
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
      <ActivityCharts activity={activity} />
      <footer className="text-sm text-muted-foreground">
        <p>
          {activity.timezone} · 14 calendar days.{" "}
          {activityDataStatus(valueSource, updating || error)}
        </p>
        {valueSource === "public" ? (
          <p>Reload after cache expiry for a newer public snapshot.</p>
        ) : null}
        <ActivitySnapshotTime generatedAt={activity.generatedAt} timezone={activity.timezone} />
        <p>
          {valueSource === "public" && "Only anonymous counts and percentages are public. "}
          Skipped occurrences are excluded.
        </p>
      </footer>
    </>
  );
}
