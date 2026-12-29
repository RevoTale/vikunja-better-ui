import { CombinedGraphQLErrors } from "@apollo/client/errors";
import { describe, expect, it } from "vitest";
import { completionFeedback, recurringActionError } from "./completion-feedback";

const ordinary = { title: "Read", recurrenceRule: null };
const recurring = {
  ...ordinary,
  recurrenceRule: {
    interval: 2,
    unit: "DAY" as const,
    mode: "FROM_COMPLETION" as const,
    keepDueTime: false,
  },
};
const confirmed = {
  status: "CONFIRMED" as const,
  undoCapability: "undo",
  repairCapability: null,
  remainingRepairSteps: [],
};

describe("completion feedback capabilities", () => {
  it("offers Undo for ordinary completion only when supplied", () => {
    expect(completionFeedback(ordinary, confirmed)).toEqual({
      notice: "Read completed.",
      undo: { capability: "undo", title: "Read" },
    });
    expect(completionFeedback(ordinary, { ...confirmed, undoCapability: null })).toEqual({
      notice: "Read completed.",
    });
  });

  it("never offers Undo for a recurring completion", () => {
    expect(completionFeedback(recurring, confirmed)).toEqual({
      notice: "Recurring task completed and renewed.",
    });
  });

  it("offers link repair without implying History is missing", () => {
    expect(
      completionFeedback(recurring, {
        ...confirmed,
        status: "CONFIRMED_REPAIR_REQUIRED",
        repairCapability: "repair",
        remainingRepairSteps: ["COPY_RELATED_LINKS"],
      }),
    ).toEqual({
      notice: "Completion saved in History. Some related links still need repair.",
      repair: { capability: "repair", title: "Read" },
    });
  });

  it.each([null, "repair"])(
    "keeps repair-required completion distinct with capability %s",
    (capability) => {
      const result = completionFeedback(recurring, {
        ...confirmed,
        status: "CONFIRMED_REPAIR_REQUIRED",
        repairCapability: capability,
      });
      expect(result.notice).toContain("still needs repair");
      expect(result.undo).toBeUndefined();
      expect(result.repair).toEqual(capability ? { capability, title: "Read" } : undefined);
    },
  );
});

it.each(["UPSTREAM_UNAVAILABLE", "UPSTREAM_REJECTED", "INTERNAL"])(
  "uses safe recurring feedback for %s",
  (code) => {
    const error = new CombinedGraphQLErrors({
      errors: [{ message: "The task action could not be completed.", extensions: { code } }],
    });
    expect(recurringActionError(error, "Check History")).toBe("Check History");
  },
);
it("keeps actionable session errors", () => {
  const error = new CombinedGraphQLErrors({
    errors: [{ message: "Log in to continue.", extensions: { code: "UNAUTHENTICATED" } }],
  });
  expect(recurringActionError(error, "Check History")).toBe("Log in to continue.");
});
