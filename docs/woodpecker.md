# Woodpecker CI

One workflow replaces the three GitHub Actions workflows. It provisions pinned
Go/pnpm tools and runs the existing Task gates on pull requests, `main`, and
`v*` release tags. `main` also runs a no-push production-image build. A release
tag repeats every Task gate before the production image is built and published.
After a successful `main` push, an official Woodpecker
plugin maintains the release PR. Its release tag creates the multi-architecture
image and a GitHub Release with generated release notes. The shared workspace
carries toolchains and caches between containers; no host paths, Docker socket,
Docker-in-Docker service, or privileged steps are required. Go, pnpm and Node
images match the production build's pinned versions.

## One-time setup

1. Enable this GitHub repository in Woodpecker, using the default config path.
2. Enable pull-request and push hooks. Require approval for forked PRs before
   running code from contributors. The repository does not need to be trusted
   and its YAML does not request privileged mode. The CI agent must allow the
   exact pinned official Buildx plugin through
   `WOODPECKER_PLUGINS_PRIVILEGED=woodpeckerci/plugin-docker-buildx:6.1.2@sha256:d26b69cbe748b8a219c707e7889d5ffb3f9214bc3c480c30fe857ff85954267c`;
   this narrowly enables the builder runtime, not arbitrary privileged steps.
3. Set the repository timeout to 120 minutes. Enable cancellation of
   previous **pull-request** pipelines, not `main` release pipelines.
4. Add the protected `github_token` secret, enabled for push and tag events
   only, never PR events. It is a classic PAT owned by `l-you`, with `repo` and
   `write:packages`; authorize organization SSO if required. It creates/updates
   release PRs, tags, releases and images. The GHCR username is the public
   token owner (`l-you`) and is fixed in the workflow, so no second secret is
   needed.
5. After the first Woodpecker run, replace the old `Required checks` GitHub
   Actions status in `main` branch protection with the actual Woodpecker status.
   Do not remove the requirement for successful checks.

These are server/repository settings, not changes the YAML can apply for you.

## Checks and releases

`go-tools` copies the pinned Go toolchain and builds only the pinned Task
binary. The separate official, digest-pinned `golangci-lint` image supplies its
matching binary, avoiding a cold compilation of every linter. `required-checks`
installs the frozen frontend dependencies, then runs `task gen:check`, `task
validate`, and `task test:ci`. Pull requests then run
`e2e-pr`: a compact Chromium/WebKit browser matrix with creation,
task-editing, PWA, discussion and mobile/Safari-risk coverage. The longer
end-to-end workflow stays in `e2e-full`, preserving coverage without making a
pull request wait for every workflow sequence. Pushes to `main` and release
tags run `e2e-full`, the complete browser matrix, before their production image
steps. `test:ci` executes the complete Go suite twice in shuffled order,
plus the frontend suite, but intentionally omits `-race`: the sole native
Woodpecker `linux/arm64` agent exposes a 47-bit virtual address space that the
Go 1.27.2 race runtime rejects before any test can start. `task test` retains
the twice-shuffled race suite for compatible developer hosts and must replace
`test:ci` once a Go release includes the upstream
[47-bit TSan fix](https://github.com/llvm/llvm-project/pull/220040).
`production-image` subsequently performs a no-push multi-platform Buildx build
on `main`, validating the production Dockerfile without Docker-in-Docker or
privileged mode. The tag pipeline repeats
`required-checks`; only then does its production Buildx step publish the image.
`task image:smoke` remains the local release-candidate check: it starts an
isolated Go TLS fixture and verifies the running image, including its non-root
user and embedded frontend. It runs probes inside the containers without
publishing host ports, then removes both containers and their network.

The official `ready-release-go` plugin keeps a reviewed release PR up to date.
It derives release changes from pull requests and skips direct commits without
an associated PR. If approved changes were pushed directly to `main`, prepare
a release PR with their changelog after the full main pipeline passes. Merge it
with the exact release title below; the normal tag verification still applies.
It calculates the version from merged PR labels. Merge its PR with the commit
title `🎉 Release X.Y.Z`, matching the reviewed version. The pinned plugin checks
that the commit message starts with `🎉 Release`; GitHub's default `Merge pull
request ...` title creates another release PR instead of a tag. Set the merge
commit title explicitly, or squash-merge while retaining the release PR title.
Only the resulting `v*` tag event can publish an image, so
ordinary `main` pushes cannot move `latest`. After that publish succeeds,
official `plugin-release` creates the matching GitHub Release with GitHub's
generated release notes. The release title can still be edited before merging
when a manual version is required.

The release helper is pinned to `2.1.1`. Its newer `4.x` ARM64 images contain
an amd64-only esbuild binary and fail before the plugin starts on the Raspberry
Pi agent. A local ARM64 smoke test reproduced the platform mismatch in
`4.1.5` on 2026-12-04. Renovate must not advance this image until an upstream ARM64 image
starts successfully; the pin is an agent-compatibility constraint, not a
general preference for an older release.

Use the plugin's default PR labels for version selection: `breaking` for a
major release, `feature` or `enhancement` for a minor release, and `bug`,
`docs`, `dependencies`, or `chore` for a patch release. This replaces the
former Release Please conventional-commit configuration; no repository-specific
release script is maintained.

Multi-platform Docker builds use native build stages and Go cross-compilation;
the final distroless image is unchanged. Neither QEMU nor host binfmt changes
are needed. Nothing is published from PRs or from separate tag events.

## Vikunja test service

PostgreSQL 19.0 runs as a digest-pinned Woodpecker service. The Go readiness
command waits for a ready database session after the required checks. Vikunja 2.8.0
then starts as a native detached step named `vikunja`, using the official
non-root image. This is Woodpecker's service mechanism with explicit startup
ordering: the scratch image has no shell to wait for PostgreSQL itself.
Neither service publishes host ports or needs the Docker socket in CI.
Trust authentication is confined to this disposable workflow network.

Both browser steps set `E2E_VIKUNJA_SERVICE=1`. The Go harness waits for
`/api/v2/info`, creates a random fixture account and removes its onboarding
Inbox and saved filter. Registration is enabled only on the test service;
mail is disabled. Fixtures and reply chains are created through Vikunja's API.
There are no direct SQL writes or shared database files. The discussion helper
checks its temporary ownership marker and the exact fixture origin before
using the test token. It stops on API errors without retrying mutations.

Each test worker signs into the disposable account when it needs native
privileges, such as issuing a scoped token or reading the trash. It reuses
that access token until shortly before expiry, then signs in again. This
keeps the full matrix within Vikunja's login limits and ten-minute token lifetime.
Only the test driver receives the fixture login. The application uses personal
API tokens. [Vikunja session lifetime](https://vikunja.io/docs/api-login-session-migration/)

SQLite was replaced because concurrent API transactions and asynchronous
Vikunja event handlers can fail with `database is locked` despite WAL and
busy_timeout. A concurrent comment/relation contract test guards this failure.
The pagination fixture separates its quote ancestors and last comment across
server timestamp seconds; Vikunja persists comments at second precision.

Woodpecker removes both services and its workspace at completion. Local
`task e2e`, `task e2e:pr` and `task demo` retain the signed Vikunja binary
and launch one temporary PostgreSQL container sharing the Dev Container's
network namespace. PostgreSQL listens only on a random loopback port, stores
its data in tmpfs, and is removed by the Go harness on success or failure.
These local commands require access to Docker from the existing Dev Container.

## Diagnostics and verification

Playwright emits redacted failure details in the Woodpecker log and copies
failure screenshots and videos into `frontend/test-results/`. Raw traces and
HTML reports are reserved for local disposable fixtures. GitHub's seven-day artifact upload
is **not** replicated: persistent browser artifacts require a separately
configured Woodpecker artifact-storage plugin/bucket. `github_token` alone does
not provide that storage. Without it, workspace files disappear after the run.

Validate YAML with `woodpecker-cli lint .woodpecker.yaml`. A real Woodpecker run
is necessary to verify agent permissions, webhook delivery, protected-secret
scope, release labels and GHCR access.

Official references: [workflow syntax](https://woodpecker-ci.org/docs/usage/workflow-syntax),
[repository settings](https://woodpecker-ci.org/docs/usage/project-settings),
[Ready release go](https://woodpecker-ci.org/plugins/ready-release-go),
[Docker Buildx plugin](https://woodpecker-ci.org/plugins/docker-buildx),
[Release plugin](https://woodpecker-ci.org/plugins/release), and
[Docker cross-compilation](https://docs.docker.com/build/building/multi-platform/#cross-compilation).

### Linter alignment — 2026-11-07

Keep the official linter image aligned with `tools/go.mod`. The dependency
upgrade uses golangci-lint 2.15.0; pipeline 129 still used the previous image
and rejected suppressions for checks it did not yet implement. Update the
multi-platform digest instead of weakening lint rules or deleting justified
suppressions. Registry metadata confirms linux/amd64 and linux/arm64 images.

The rerun (134) exposed a second distinction: a source build using upgraded
`tools/go.mod` transitive dependencies can contain newer gosec rules than the
official linter binary of the same version. The five justified gosec exceptions
now use rule-specific `#nosec Gxxx -- reason` annotations. This preserves the
security rule scope and rationale without unused cross-linter `nolint` directives.
