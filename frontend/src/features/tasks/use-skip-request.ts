import { useMutation } from "@apollo/client/react";
import { SkipRecurringTaskDocument, type SkipRecurringTaskInput } from "@/graphql/graphql";
import { recurringActionError } from "./completion-feedback";

const uncertainSkip =
  "Skip could not be confirmed. Check the next due date and History before acting.";

export function useSkipRequest(
  onChanged: () => Promise<unknown>,
  setError: (message: string) => void,
) {
  const [skip] = useMutation(SkipRecurringTaskDocument);
  return async (input: SkipRecurringTaskInput) => {
    try {
      const payload = (await skip({ variables: { input } })).data?.skipRecurringTask;
      if (payload) return payload;
      setError(uncertainSkip);
    } catch (caught) {
      setError(recurringActionError(caught, uncertainSkip));
    }
    await onChanged().catch(() => undefined);
    return undefined;
  };
}
