import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PriorityChart } from "./activity-charts";

describe("Activity priority colors", () => {
  it("keeps Do now red and Urgent orange in both the ring and legend, even out of order", () => {
    const html = renderToStaticMarkup(
      <PriorityChart
        activity={{
          total: 3,
          priorities: [
            { priority: "DO_NOW", count: 2 },
            { priority: "URGENT", count: 1 },
          ],
        }}
      />,
    );
    const circles = Array.from(html.matchAll(/<circle[^>]+class="([^"]+)"/g), (item) => item[1]);
    expect(circles).toEqual([
      "text-destructive",
      "text-orange-600",
      "text-destructive",
      "text-orange-600",
    ]);
    expect(html.match(/stroke="currentColor"/g)).toHaveLength(2);
    expect(html.match(/fill="currentColor"/g)).toHaveLength(2);
  });
});
