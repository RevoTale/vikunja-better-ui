# Test resource policy

Keep test isolation, browser coverage and diagnostics when tuning the runners.
Measure the same workload before and after; do not equate fewer checks with an
optimization.

## Runner decisions

- Vitest uses `threads` with at most four workers, capped by
  `os.availableParallelism()` on smaller runners. File isolation stays enabled.
  This trades a small unit-run latency increase for substantially lower sampled
  process-tree RSS on many-core machines.
- Playwright retains one worker and sequential scenario ordering. Tests mutate
  one isolated Vikunja instance backed by PostgreSQL; increasing workers without independent
  fixtures introduces contention and state collisions. The full matrix has one
  desktop project plus focused phone and WebKit projects. This keeps each
  behavior covered while avoiding duplicate execution at nearly identical
  desktop and tablet viewports.
- Pull requests run representative Chromium/WebKit smoke scenarios covering personal-token
  isolation, HTTP access and session continuity, mobile layout, task
  creation and workflow, ready-now count, PWA, rich text, discussion editing,
  task editing, relations, and mobile/WebKit risks. Pushes to `main` and
  release tags run the full matrix before a production image is built or
  published. The full matrix is the release gate; the smoke matrix gives fast
  feedback without pretending to replace it.
- Woodpecker builds the pinned Task command and copies the matching official
  golangci-lint binary. It shares Go module/build caches between validation and
  E2E steps, so fixture generation does not download Gqlgen a second time.
  Browser downloads remain explicit because the current runner has no approved
  persistent browser-cache volume.
- CI keeps failure screenshots, videos and redacted diagnostics. Raw traces and HTML
  action reports can capture credentials, so only local runs with disposable
  fixtures retain these for debugging. Use the harness when running with `CI=true`.
- E2E and demo builds use normal `go build`, not `go build -a`. Go's build cache
  tracks embedded asset content. The harness builds the frontend before Go uses its embedded
  files. A separate `task gen:check` detects stale generated GraphQL output.
  Removing the duplicate frontend GraphQL generation from fixture setup avoided
  one 0.71-second subprocess with a sampled peak of 200.8 MiB in the arm64
  Dev Container. That measurement covers only this subprocess. Never overlap a Vite rebuild with a Go embed build.
- Keep Go's `-race -count=2 -shuffle=on` and normal package concurrency. Existing
  concurrency tests use synchronization channels and bounded negative assertions;
  their deadlines are part of the behavior, not idle sleeps to remove.
- Combobox tests wait for the previous popup to disappear before reopening it.
  A matching URL or selected label does not mean its exit animation has finished.
  Do not replace these assertions with sleeps, forced clicks or longer timeouts.

The policy tests in `tests/e2e/harness/test-policy.test.mjs` guard the worker
budget, file isolation, browser-project inventory and first-failure diagnostics.

## Reproduce measurements

Run inside the already-running Dev Container, with no competing test/build job:

```sh
# Any command: elapsed wall time and sampled descendant RSS.
go run ./tests/e2e/harness measure pnpm --dir frontend run test
go run ./tests/e2e/harness measure go test -race -count=2 -shuffle=on ./...

# Browser processes only, excluding fixture/build preparation and server siblings.
E2E_MEASURE=1 go run ./tests/e2e/harness run \
  task-discussion-controls.spec.ts task-list-size.spec.ts \
  task-discussion-rich-text.spec.ts --reporter=line

# Entire harness, including fixture servers and builds.
go run ./tests/e2e/harness measure task e2e

# Fast PR browser matrix.
go run ./tests/e2e/harness measure task e2e:pr
```

The Linux sampler uses `ps` every 250 ms and writes JSON to stderr. It propagates
command failure rather than hiding it. `peakTreeRssMiB` sums descendant RSS at
each sample: shared pages can be counted more than once, and short-lived peaks
can be missed. If every successful sample reads zero because a short command
has already exited, the sampler uses the Linux peak RSS from the command's
exit status. That fallback measures a single process peak and can underestimate
the simultaneous total for a tree. The sample count still counts only `ps` reads.
This is not unique physical RAM, retained heap or a leak test.
`null` means no sample was collected, not zero memory. The sampler itself and
unrelated editor/preview processes are excluded.

## Experiment ledger — 2026-10-15

Linux ARM64 Dev Container, 15 available CPUs, Node 26.11.1, Go 1.27.2.
Warm dependency/build caches; the existing preview stayed running. RSS values
below are sampled process-tree sums, not container-wide memory.

| Experiment | Before → after | Verdict |
| --- | --- | --- |
| Cached Go build instead of `-a`, three paired runs | Median 3.27 s → 0.09 s; normal builds finished below the sampling interval | Keep; no source/build step omitted |
| Vitest default forks → four isolated threads, three paired full runs | Median 1590.2 → 852.5 MiB; 0.94 → 1.28 s; all 300 tests passed | Keep; ~46% less RSS for +0.34 s |
| Go package concurrency `-p=4`, same doubled shuffled race suite | 1503.4 → 498.6 MiB; 2.44 → 4.60 s | Reject; nearly doubles runtime |
| Retry-only video, same 48 browser cases | 43.39 → 41.97 s; 1398.0 → 1419.2 MiB | Revert; no convincing speed/memory gain |
| API login + direct discussion navigation, same 48 cases | 43.39 → 69.25 s; 1398.0 → 1176.7 MiB | Revert; slower despite less RSS |
| UI login + direct discussion navigation, same 48 cases | 43.39 → 78.17 s; 1398.0 → 1181.0 MiB | Revert; keep the original navigation |
| Focused browser projects, warm full fixture | 469 → 188 executions; 563.38 → 206.82 s; 2618.2 → 2146.4 MiB | Keep; one desktop pass plus targeted phone/WebKit checks preserve browser-specific coverage without repeating equivalent viewports |
| Compact PR browser matrix, warm fixture | 12 executions; 22.60 s; 1666.4 MiB | Keep; covers representative Chromium flows plus PWA, mobile and WebKit editor paths before the complete main/tag gate |

The initial full baseline took 563.38 s / 2618.2 MiB but had one 45-second
combobox timeout (468 passed). Do not use that failed run to claim an overall
speedup. Trace inspection localized the test's premature popup reopening; after
waiting for each close transition, 20/20 focused mobile repetitions passed.
No scenario assertion or retry was removed for the current matrix. Only repeated
execution at equivalent tablet/desktop viewports was removed; mobile, WebKit,
PWA and timezone-specific cases remain targeted projects. These local
measurements do not predict CI hardware timings.

Final verification after review: `task gen:check`, `task validate`, `task test`
and `task e2e` passed. Frontend: 324 tests; E2E: all 188 selected scenarios in
3.4 minutes. The final browser-only sampled peak was 2146.4 MiB. The fast PR
matrix runs 12 high-signal Chromium/WebKit cases; `main` and release tags keep
the complete matrix before image build/publish.

## References

- [Vitest performance and isolated worker pools](https://vitest.dev/guide/improving-performance.html).
- [Playwright recording modes](https://playwright.dev/docs/test-use-options#recording-options).
- [Go build flags and cache](https://pkg.go.dev/cmd/go#hdr-Build_packages_and_dependencies).
