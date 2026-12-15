import { useMutation, useQuery } from "@apollo/client/react";
import { Link, Outlet, useLocation } from "@tanstack/react-router";
import { CalendarDays, Layers, ListChecks, LogOut, Menu, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";

import { BrandMark } from "@/components/brand-mark";
import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { PageShare } from "@/components/page-share";
import { Button, buttonVariants } from "@/components/ui/button";
import { MoreViews, needsPrivateDocument } from "@/features/navigation/more-page";
import { createActionForPath } from "@/features/tasks/create-action";
import { creationContext } from "@/features/tasks/creation-context";
import { NavigationCountBadge } from "@/features/tasks/navigation-count-badge";
import { useNavigationCounts } from "@/features/tasks/use-navigation-counts";
import { LogoutDocument, SessionDocument } from "@/graphql/graphql";
import { graphQLErrorMessage } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import { finishSessionChange } from "./session-change";
import { currentCSRFToken } from "./session-link";

const navigation = [
  { to: "/week", label: "Schedule", mobileLabel: "Schedule", icon: CalendarDays },
  { to: "/today", label: "Today’s tasks", mobileLabel: "Today’s tasks", icon: ListChecks },
  { to: "/active", label: "Active work", mobileLabel: "Active", icon: Layers },
  { to: "/more", label: "More", mobileLabel: "More", icon: Menu },
] as const;

const morePaths = new Set([
  "/more",
  "/recurring",
  "/jobs",
  "/unscheduled",
  "/history",
  "/plan",
  "/activity",
  "/all-time-activity",
]);

function SignOutControls({ sessionError }: { sessionError: unknown }) {
  const [logout, { loading }] = useMutation(LogoutDocument);
  const [signOutError, setSignOutError] = useState("");

  async function signOut() {
    setSignOutError("");
    const csrfToken = currentCSRFToken();
    if (!csrfToken) {
      setSignOutError(
        graphQLErrorMessage(sessionError, "Your session is unavailable. Refresh the page."),
      );
      return;
    }
    try {
      const result = await logout({ variables: { csrfToken } });
      if (result.data?.logout.authenticated !== false) {
        setSignOutError("Sign-out could not be confirmed. Refresh the page before trying again.");
        return;
      }
    } catch (caught) {
      setSignOutError(graphQLErrorMessage(caught, "Sign-out failed. Try again."));
      return;
    }
    finishSessionChange("/login?returnTo=%2Fweek");
  }

  return (
    <div className="grid gap-2">
      <Button
        variant="ghost"
        className="min-h-11 justify-start"
        onClick={signOut}
        disabled={loading}
      >
        <LogOut /> Sign out
      </Button>
      {signOutError ? (
        <p className="text-sm text-destructive" role="alert">
          {signOutError}
        </p>
      ) : null}
    </div>
  );
}

function HeaderActions() {
  const { pathname, searchStr } = useLocation();
  if (/^\/tasks\/new\/?$/i.test(pathname)) return null;
  const action = createActionForPath(pathname);
  return (
    <div className="flex items-center gap-1">
      <PageShare />
      <Link
        className={cn(buttonVariants({ size: "sm" }), "max-sm:min-h-11")}
        aria-label={action.label}
        to="/tasks/new"
        reloadDocument={needsPrivateDocument()}
        search={{
          type: action.type,
          returnTo: pathname + searchStr,
          ...creationContext(pathname, searchStr),
        }}
      >
        <Plus aria-hidden="true" />
        <span className="sm:hidden">New</span>
        <span className="hidden sm:inline">{action.label}</span>
      </Link>
    </div>
  );
}

export function AppShell({
  children,
  mainClassName,
}: {
  children?: ReactNode;
  mainClassName?: string;
}) {
  const location = useLocation();
  const counts = useNavigationCounts(location.pathname);
  const { data, loading: sessionLoading, error: sessionError } = useQuery(SessionDocument);
  const signOutControls = <SignOutControls sessionError={sessionError} />;

  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-svh overflow-y-auto border-r border-sidebar-border bg-sidebar p-4 lg:flex lg:flex-col">
        <Brand timezone={data?.session.vikunjaUser?.timezone} loading={sessionLoading} />
        <nav className="mt-8 grid gap-1" aria-label="Main navigation">
          {navigation
            .filter((item) => item.to !== "/more")
            .map((item) => (
              <NavigationLink
                key={item.to}
                {...item}
                counts={counts}
                currentPath={location.pathname}
              />
            ))}
        </nav>
        {location.pathname !== "/more" && (
          <div className="my-5">
            <MoreViews sidebar />
          </div>
        )}
        <div className="mt-auto">{signOutControls}</div>
      </aside>
      <div className="min-w-0 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <header className="app-safe-header sticky top-0 z-10 flex min-h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur lg:px-8">
          <div className="min-w-0 flex-1 lg:hidden">
            <Brand timezone={data?.session.vikunjaUser?.timezone} loading={sessionLoading} />
          </div>
          <p className="hidden truncate text-sm text-muted-foreground sm:block sm:max-lg:max-w-32">
            {data?.session.vikunjaUser?.username}
          </p>
          <HeaderActions />
        </header>
        <main
          className={cn(
            "app-safe-content mx-auto w-full max-w-6xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8",
            mainClassName,
          )}
        >
          {children ?? <Outlet />}
          {location.pathname === "/more" ? (
            <div className="mx-auto mt-5 max-w-3xl border-t pt-2 lg:hidden">{signOutControls}</div>
          ) : null}
        </main>
      </div>
      <nav
        className="app-safe-navigation fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 gap-1 border-t bg-background px-1 pt-1 lg:hidden"
        aria-label="Main navigation"
      >
        {navigation.map((item) => (
          <NavigationLink
            key={item.to}
            {...item}
            counts={counts}
            currentPath={location.pathname}
            compact
          />
        ))}
      </nav>
    </div>
  );
}

function Brand({ timezone, loading }: { timezone: string | undefined; loading: boolean }) {
  return (
    <Link
      to="/week"
      reloadDocument={needsPrivateDocument()}
      search={{ project: "all" }}
      className="flex w-full items-center gap-2.5 rounded-sm leading-tight outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <BrandMark className="size-8 shrink-0" />
      <span className="min-w-0">
        <span className="block font-serif text-base font-semibold tracking-tight sm:text-lg">
          Better Vikunja
        </span>
        <span
          data-slot="timezone"
          title={timezone}
          className="mt-0.5 block min-h-4 truncate text-[0.65rem] leading-4 text-muted-foreground"
        >
          {timezone ? (
            `Timezone ${timezone}`
          ) : loading ? (
            <span role="status" aria-label="Loading timezone" className="block py-0.5">
              <LoadingPlaceholder className="h-3 w-32 max-w-full" />
            </span>
          ) : (
            "Timezone unavailable"
          )}
        </span>
      </span>
    </Link>
  );
}

function NavigationLink({
  to,
  label,
  mobileLabel,
  icon: Icon,
  compact = false,
  counts,
  currentPath,
}: (typeof navigation)[number] & {
  compact?: boolean;
  counts: ReturnType<typeof useNavigationCounts>;
  currentPath: string;
}) {
  const active = currentPath === to || (to === "/more" && morePaths.has(currentPath));
  return (
    <Link
      to={to}
      reloadDocument={needsPrivateDocument()}
      {...(to === "/more" ? {} : { search: { project: "all", page: 1 } })}
      className={cn(
        "relative flex items-center gap-3 rounded-md text-sm font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        compact
          ? "my-1 min-h-14 flex-col justify-center gap-1 rounded-xl px-0 text-[0.66rem]"
          : "min-h-11 px-3",
        active && "bg-foreground text-background hover:bg-foreground hover:text-background",
      )}
      aria-current={active ? "page" : undefined}
    >
      <Icon className="size-5" aria-hidden="true" />
      <span className={cn(compact && "whitespace-nowrap")}>{compact ? mobileLabel : label}</span>
      {to === "/today" || to === "/active" ? (
        <span className={compact ? "absolute top-1 left-[calc(50%+0.125rem)]" : "ml-auto"}>
          <NavigationCountBadge to={to} {...counts[to]} />
        </span>
      ) : null}
    </Link>
  );
}
