# Updating dependencies

## Where versions are set

| Update | Files to review together |
| --- | --- |
| React packages, code generators and pnpm | [Frontend manifest](../frontend/package.json), [lockfile](../frontend/pnpm-lock.yaml) and [install policy](../frontend/pnpm-workspace.yaml) |
| Generated shadcn components | [Base Nova configuration](../frontend/components.json) and [installed components](../frontend/src/components/ui) |
| Go libraries and gqlgen | [Application module](../go.mod) and its checksums |
| Task and golangci-lint | [Tools module](../tools/go.mod), its checksums and [Woodpecker tool setup](../.woodpecker.yaml) |
| Build runtimes | [Production Dockerfile](../Dockerfile), [Dev Container features](../.devcontainer/devcontainer.json), [Dev Container Dockerfile](../.devcontainer/Dockerfile) and [CI](../.woodpecker.yaml) |

For a combined update, compare the manifests with the registries as well as
open Renovate PRs. Release-age rules can delay a PR. Check the combined
lockfile with a frozen install in the project Dev Container. If a generator
changed its output, run `task gen` and review the source changes. Run
`task gen:check`, `task validate` and `task test` on the final tree.
For browser or routing changes, also run `task e2e:pr`.
[CI and release checks](woodpecker.md#checks-and-releases)

## Refreshing shadcn components

Keep the configured Base Nova preset. Shadcn defaults to Base UI and also
offers React Aria and Radix. Switching the base would change the primitives
and state selectors behind the application's existing wrappers. A registry
refresh only needs the components the application already uses.
[Base UI default](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default)
and [React Aria option](https://ui.shadcn.com/docs/changelog/2026-07-react-aria)

After updating the dependencies and installing the lockfile, run
`pnpm dlx shadcn@latest add <installed-components> --dry-run` from `frontend/`.
Review the result and rerun with `--yes --overwrite` in place of `--dry-run`.
Identical files can be skipped by the CLI. Keep local customizations in
application wrappers and check those wrappers against the new output.

## Renovate and build tools

Renovate extends the RevoTale organization preset, which follows the official
`config:best-practices` preset. In particular, npm releases must be at least
three days old before Renovate creates a branch; pnpm independently rejects
packages newer than one day during a frozen install unless their exact versions
appear in the workspace exceptions. On 2026-12-15 the owner approved updating
all packages including Vite 8.4.3 and @types/react 19.3.4 within that window.
Only those two exact versions bypass the one-day delay. Remove exceptions
when they expire on the next refresh. The scoped minimatch 11.0.13 override
covers the vulnerable version selected by graphql-config 6.0.0. Recheck
the override with a frozen install, code generation and `pnpm audit` when
graphql-config changes.

The Dependency Dashboard shows updates waiting for either policy. This repository uses only
Renovate's built-in Dockerfile, Dev Container, npm, and Go module managers.

Renovate groups runtime updates so Go, Node.js, and pnpm pins change together.
Go module updates run `go mod tidy`, npm updates deduplicate the pnpm lockfile,
and major upgrades stay in separate PRs labeled `breaking`. Renovate-hosted
does not run arbitrary repository generation commands, so CI still requires
committed GraphQL and route output to remain unchanged. The Vite production
bundle is built during CI and is deliberately not committed; dependency
updates that only change chunk contents or hashes therefore do not create
generated-source drift. A tool upgrade that changes committed generated source
still needs a reviewed follow-up commit rather than bypassing `task gen:check`.

The production and development images copy pnpm from the official,
digest-pinned pnpm image. The frontend build runs on the separately pinned
Node.js image, also used by Woodpecker checks. Task and golangci-lint are
isolated as standard Go tool dependencies in `tools/go.mod`; the Dev Container
installs those exact versions with `go install tool`. Woodpecker builds the
pinned Task command and copies the matching official, digest-pinned
golangci-lint binary instead of recompiling every linter for each pipeline.
Gqlgen remains a tool of the application module. No global npm, Corepack,
custom Renovate manager, or version-check script is required.
