import { useApolloClient, useMutation } from "@apollo/client/react";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { UpdateTaskDocument, type UpdateTaskInput } from "@/graphql/graphql";
import { graphQLErrorMessage } from "@/lib/user-error";
import { useReferenceFeedback } from "./use-reference-feedback";

export function useTaskEditorSave(taskId: string, returnTo: string, csrfToken: string | undefined) {
  const client = useApolloClient();
  const referenceFeedback = useReferenceFeedback();
  const navigate = useNavigate();
  const [update] = useMutation(UpdateTaskDocument);
  const saving = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(input: Omit<UpdateTaskInput, "csrfToken">) {
    if (saving.current) return;
    if (!csrfToken) {
      setError("Your session is unavailable. Refresh and sign in again.");
      return;
    }
    saving.current = true;
    setPending(true);
    setError("");
    let confirmed = false;
    try {
      const result = await update({ variables: { input: { ...input, csrfToken } } });
      if (!result.data?.updateTask) throw new Error("Update was not confirmed.");
      confirmed = true;
      referenceFeedback(result.data.updateTask.referenceLinking, csrfToken);
      for (const fieldName of ["tasks", "week", "day"]) client.cache.evict({ fieldName });
      await navigate({ to: "/tasks/$taskId", params: { taskId }, search: { returnTo } });
    } catch (caught) {
      setError(
        confirmed
          ? "Saved, but the task page could not be opened. Reload the page."
          : graphQLErrorMessage(
              caught,
              "The update could not be confirmed. Reload the task before retrying.",
            ),
      );
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return { error, setError, pending, save };
}
