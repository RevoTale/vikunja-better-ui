import type { ReactNode } from "react";
import type { ProjectsQuery } from "@/graphql/graphql";
import { cn } from "@/lib/utils";
import type { ListSearch } from "./list-search";
import { TaskListFilters } from "./task-list-filters";

export function TaskListHeader({
  title,
  description,
  projects,
  supportsLabels,
  supportsPriority,
  search,
  setSearch,
  navigation,
  titleSuffix,
}: {
  title: string;
  description: string;
  projects: ProjectsQuery["projects"]["items"];
  supportsLabels: boolean;
  supportsPriority: boolean;
  search: ListSearch;
  setSearch: (search: ListSearch) => void;
  navigation?: ReactNode;
  titleSuffix?: ReactNode;
}) {
  return (
    <div>
      <div>
        <h1 id="page-title" className="page-title flex items-center gap-3">
          {title}
          {titleSuffix}
        </h1>
        <p
          className={cn("mt-1 text-sm text-muted-foreground", navigation && "min-h-10 sm:min-h-5")}
        >
          {description}
        </p>
      </div>
      {navigation}
      <TaskListFilters
        projects={projects}
        supportsLabels={supportsLabels}
        supportsPriority={supportsPriority}
        search={search}
        setSearch={setSearch}
      />
    </div>
  );
}
