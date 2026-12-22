import { useApolloClient, useMutation, useQuery } from "@apollo/client/react";
import { useRef, useState } from "react";
import {
  SessionDocument,
  SetTaskRelationDocument,
  type SetTaskRelationInput,
  TaskRelationshipsDocument,
} from "@/graphql/graphql";
import { graphQLErrorMessage } from "@/lib/user-error";

export function useTaskRelations(taskId: string) {
  const query = useQuery(TaskRelationshipsDocument, { variables: { taskId } });
  const session = useQuery(SessionDocument);
  const client = useApolloClient();
  const [mutate] = useMutation(SetTaskRelationDocument);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const [failure, setFailure] = useState<{ message: string; readError?: unknown }>();

  async function change(input: Omit<SetTaskRelationInput, "csrfToken">) {
    const csrfToken = session.data?.session.csrfToken;
    if (inFlight.current) return false;
    if (!csrfToken) {
      setFailure({ message: "Sign in again before changing relationships." });
      return false;
    }
    inFlight.current = true;
    setPending(true);
    setFailure(undefined);
    try {
      const result = await mutate({ variables: { input: { ...input, csrfToken } } });
      const confirmed = result.data?.setTaskRelation;
      if (!confirmed) throw new Error("Missing confirmation");
      // Keep the confirmed list if the follow-up read fails. Later reads replace it normally.
      query.updateQuery(() => ({ taskRelationships: confirmed }));
      await client
        .refetchQueries({ include: [TaskRelationshipsDocument] })
        .catch((readError: unknown) => {
          setFailure({
            readError,
            message: "Relationship saved. Refresh to update the displayed relationships.",
          });
        });
      return true;
    } catch (caught) {
      setFailure({
        message: graphQLErrorMessage(
          caught,
          "Relationship could not be confirmed. Refresh before retrying.",
        ),
      });
      return false;
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  async function refresh() {
    try {
      await query.refetch();
      setFailure(undefined);
    } catch {
      // The query exposes the read error. Keep any saved-change warning until success.
    }
  }

  const error =
    failure?.readError && failure.readError !== query.error ? "" : (failure?.message ?? "");
  return { query, change, pending, error, refresh };
}
