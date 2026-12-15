import { TaskBackLink } from "@/features/tasks/task-back-link";
import { DiscussionHeader } from "./discussion-header";
import { DiscussionThread } from "./discussion-thread";

export function DiscussionPage({
  taskId,
  returnTo,
  commentId,
}: {
  taskId: string;
  returnTo: string;
  commentId: string | undefined;
}) {
  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <TaskBackLink taskId={taskId} returnTo={returnTo} />
      <DiscussionHeader taskId={taskId} />
      <DiscussionThread key={taskId} taskId={taskId} linkedCommentId={commentId} />
    </section>
  );
}
