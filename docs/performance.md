# Go performance budget

The Go service is intentionally small and stateless. Optimize measured request
paths instead of adding caches or changing Vikunja semantics.

## Current baseline

### Saving a recurring occurrence — 2026-12-28

`BenchmarkSkipWithRelatedTasks` uses one ordinary label, two existing markers
and 23 direct links, including 21 closed targets. The service test counts
38 upstream calls for Skip and 37 for Complete. Skip previously needed 39
by inspection. Resolving both markers from one catalogue saves one read.
All 23 link writes still run sequentially. If the 18th response is lost,
Repair reads both tasks and both link sets, then writes only five or six gaps.

Linux arm64, Go 1.27.5, five logical processors, three runs of 100,000
iterations against the in-memory client before and after the change. The
browser path now includes a bounded context. Allocations changed from 60 to
62 per operation and bytes from 13,316 to 12,867–12,868. Process CPU was
0.78–0.94 s before and 0.76–0.83 s after. A separate run sampled peak RSS at
30,464 and 29,584 KiB respectively. Peaks varied across runs. This fixture
does not measure production latency, network costs or browser memory.

### Today and calendar order — 2026-12-22

Compared acff29b with the new order in the Linux arm64 Dev Container.
For each version run three processes with 100 iterations of each benchmark
below. Use `go test -c ./internal/service`, then the test binary with
`-test.run=^$ -test.bench='^Benchmark(ListActiveTasks|ListWeek|ScheduleWeek)$' -test.benchtime=100x -test.benchmem`.
The sort reads existing task pointers when selecting finish times to avoid
copying full Vikunja tasks for each comparison.

| Fixture | Before ms/op | After ms/op | Before → after allocations/op |
| --- | ---: | ---: | ---: |
| ListActiveTasks (Today), 5,000 tasks | 4.44–4.51 | 2.77–3.00 | 24 → 24 |
| ListWeek, 5,000 tasks | 6.89–7.21 | 6.95–7.50 | 54 → 54 |
| ScheduleWeek/ledger, 1,000 recurring sessions | 3.87–4.53 | 4.42–5.51 | 75 → 75 |
| ScheduleWeek/schedule, same sessions | 3.06–4.15 | 3.01–4.66 | 61 → 61 |

Across the four fixtures combined, process CPU (user + system) was
1.81–1.88 s before and 1.65–1.86 s after. Peak RSS was 39,476–42,496 KiB
before. Afterward two runs peaked at 41,656 and 45,488 KiB and one reached
91,304 KiB. The higher peak is unexplained. The ledger now resolves each
session with the same recurrence logic as the grid. These timings do not
establish a change in user-visible latency. The first two fixtures each
read five simulated pages, the latter two operate in memory. The paginated
session-order test checks one upstream read for one page. No production
traffic, browser CPU or real Vikunja latency was measured.

### Simultaneous Schedule deadlines — 2026-12-15

The UI used to scan a growing array of session lanes for every deadline.
It now groups consecutive flags at one minute after sorting and checks
at most three session depths. Session lanes are allocated separately.

In the Linux arm64 Dev Container with Node 26.15.0, compare `layout`
at 433d3a2 with the new implementation. Use equal deadlines at minute 900,
distinct keys and the same title. Warm up once per size, collect garbage,
then measure the user and system CPU delta with `process.cpuUsage()`.
Each of three fresh processes per version ran these sizes in order.

| Flags × iterations | Before CPU (ms) | After CPU (ms) |
| --- | ---: | ---: |
| 100 × 100 | 8.4–9.5 | 2.5–4.6 |
| 1,000 × 10 | 34.6–38.2 | 1.5–4.2 |
| 10,000 × 1 | 302–343 | 1.0–2.7 |

Peak process RSS across the sequence was 81,076–81,416 KiB before and
76,648–80,820 KiB after. These stress results isolate placement at equal
times. They do not measure DOM cost, allocations or typical page latency.
The Week query and refresh policy are unchanged.

### Schedule home — 2026-12-14

The previous Day query sent the selected date as `containing` on each
navigation. Moving from Monday through Sunday changed the Week input six
times. The new Day view retains the loaded week key. The mocked browser
test counts one initial Week read, zero additional reads when selecting
another day in that week and one when moving into next week. These counts
exclude authentication, metadata and periodic refreshes.

The Go placement loop uses the next existing day boundary and stops after
the last covered day. Two Linux arm64 Dev Container processes per version,
300 iterations each of `BenchmarkScheduleWeek/schedule`, used the fixture below.
CPU samples came from Go profiles and peak RSS from sampled Linux VmHWM.

| Placement | B/op | Allocs/op | CPU samples | Peak RSS (KiB) |
| --- | ---: | ---: | ---: | ---: |
| Before | 7,698,211–7,698,275 | 61 | 0.77–0.86 s | 59,736–76,860 |
| After | 7,698,253–7,698,270 | 61 | 0.65–0.88 s | 43,828–52,176 |

CPU ranges overlap and allocations stayed level. Peak memory varies by
process. These observations do not establish production speed or memory
gains. Browser CPU and heap and production HTTP latency remain unmeasured.

### Schedule placement — 2026-12-13

For a week eight years ahead, `BenchmarkScheduleDistantWeek` projects
100 daily date-only tasks in UTC. Two one-iteration runs on Linux arm64
before skipping elapsed calendar cycles took 410–426 ms with 40.7 MB
allocated per operation. After the change they took 0.77–0.85 ms with
0.97 MB allocated. These are in-process measurements with decoded tasks,
excluding network and rendering. The 10,000 placement limit still applies.

Compared the default Week ledger with Schedule in the Linux arm64 Dev
Container. `BenchmarkScheduleWeek` starts with 1,000 decoded daily sessions,
each with one live entry and four projections. Two separate processes per
mode ran 300 iterations with `-test.benchmem` and `-test.cpuprofile`.

| Mode | Allocated B/op | Allocs/op | CPU samples per 300 iterations | Process peak RSS (KiB) |
| --- | ---: | ---: | ---: | ---: |
| Week list | 7,700,849–7,700,859 | 75 | 1.26–1.28 s | 74,968–85,748 |
| Schedule | 7,698,251–7,698,272 | 61 | 1.39–1.43 s | 72,712–85,196 |

Peak RSS uses Linux `VmHWM` sampled while the test process ran. These
measurements include the Go runtime and profiler. They exclude server
startup, GraphQL mapping, browser rendering and production traffic.
Schedule performs extra interval checks. This sample does not establish
a memory reduction or a production CPU budget.

`TestScheduleGroupsWindowsAndSavedHistory` verifies one upstream task-page
read for one page including history and multi-day work. Additional pages
follow the existing Week pagination rules. The overlap filter can bring
back more records than the ledger. Current and future periods also need
older open tasks to find monthly sources with zero `repeat_after`.
There is no request per occurrence or day column.

### Ongoing development requirement — 2026-11-09

Resource efficiency applies across the project, including MCP, private workflows,
public responses and background processing. Consider allocations, external request
count, RAM and CPU when designing changes; it is not limited to simple requests.
For affected expensive paths, compare representative before/after measurements
and record unmeasured dimensions. Use deterministic call-count tests for request
fan-out, `-benchmem` for allocations, CPU profiles for computation and idle/peak
RSS under load for process memory. These metrics are related but not interchangeable.

Keep permission isolation, freshness, cancellation, bounded work and correctness.
Do not remove validation/confirmation reads merely to lower a count. Set new
numeric budgets from evidence rather than inventing targets. See
[ADR-010](decisions/0010-semantic-api-and-mcp.md).

### Personal sessions — 2026-11-18

On the linux/arm64 Dev Container, three runs of `BenchmarkSessionParse` with
10,000 iterations measured 1,595–1,597 B/op and 19 allocations for the old
signed cookie, and 256 B/op and 4 allocations for the AES-GCM credential.
This measures parsing only. HTTP cookie handling, frontend latency and
whole-process RSS are outside the benchmark. Private GraphQL operations and
Jobs callers share the transport but scope metadata coalescing to their own
request. Public aggregates retain their separate configured client.

### Active work navigation count — 2026-11-19

The Active work navigation badge has a dedicated count. In three linux/arm64
Dev Container runs of `BenchmarkActiveWorkTotal` on 2026-11-19, both paths
read five pages of 1,000 tasks. Building the list with a one-item output page
used 330,116–330,194 B/op and 23 allocations. Counting and checking page
boundaries used 1,795–1,819 B/op and 22 allocations. The benchmark uses
already decoded tasks. It excludes Vikunja latency, HTTP decoding and
whole-process memory.

### Historical measurements

Fresh pre-MCP baseline, 2026-11-09, Linux arm64 Dev Container, Go 1.27.2,
three runs (`-benchmem -count=3`), existing 5000-task fixtures:

| Benchmark | Median ns/op | B/op range | allocs/op |
| --- | --- | --- | --- |
| BenchmarkListActiveTasks | 4,314,865 | 342,771–342,869 | 24 |
| BenchmarkListWeek | 7,607,349 | 8,677,032–8,677,053 | 54 |

This is a new baseline, not evidence of an optimization or a controlled comparison
with older toolchains. CPU profiles, loaded process RSS and MCP overhead remain
unmeasured at this checkpoint. External request-count evidence remains in the
upstream audit until new adapter-specific measurements are available.

Measurements were taken in the Linux arm64 Dev Container with Go 1.26.6. The
current app binary used 9.76 MiB RSS while idle. RSS is the relevant
physical-memory metric for Go; VSS includes large virtual address-space
reservations and is not a useful allocation target.

The benchmarks use representative task payloads and must remain in the test
suite:

```sh
go test ./internal/vikunja -run=^$ -bench=BenchmarkClientTaskPage -benchmem -benchtime=10x -count=5
go test ./internal/service -run=^$ -bench=BenchmarkListActiveTasks -benchmem -benchtime=20x -count=5
go test ./internal/service -run=^$ -bench=BenchmarkListWeek -benchmem -count=5
go test ./internal/auth -run=^$ -bench=BenchmarkSessionParse -benchmem -benchtime=10000x -count=5
```

Median results from the optimization baseline and the current implementation:

| Path | Before | Current | Result |
| --- | --- | --- | --- |
| Decode a 1000-task Vikunja page | 7.70 ms, 4,890,864 B/op, 6,112 allocs/op | 6.38 ms, 3,432,698 B/op, 6,087 allocs/op | 29.8% fewer allocated bytes; timing remains workload-sensitive |
| Build and page a 5000-task active list | 6.12 ms, 7,717,132 B/op, 13 allocs/op | 1.63 ms, 341,627 B/op, 22 allocs/op | 95.6% fewer allocated bytes; bounded parallel page scheduling costs about 1.4 KiB per list |
| Group a 5000-task current Week response | — | 4.42 ms, 6,024,202 B/op, 49 allocs/op | Baseline includes the 5000 task copies retained in the returned seven-day view |
| Verify a session cookie | 2.15 us, 1,912 B/op, 21 allocs/op | 1.96 us, 1,848 B/op, 20 allocs/op | one allocation and 64 bytes removed per authenticated request; timing is within normal variance |

Real RSS depends on concurrent requests and Vikunja response sizes. The client
rejects each upstream response body above 4 MiB, and active views reject more
than 10,000 candidate tasks. These are safety bounds, not a promise that every
allowed input fits a fixed small memory limit.

## Production image build context — 2026-11-18

On the arm64 development checkout with local tooling installed, matched
BuildKit COPY exports contained 94,011,322 regular-file bytes across 3,577
files before narrowing the inputs and 3,781,698 bytes across 789 files after
the change. All Node module directories are excluded from the context. The Go
stage now copies `cmd/` and `internal/` alongside its module manifests. These
figures describe the checkout’s eligible inputs. BuildKit transfer counters
also reflect earlier cached transfers. Clean CI checkout speed was not measured.

## Static frontend delivery

The Vite production bundle is generated under the ignored
`internal/web/assets/dist` directory and embedded into the Go binary during the
build. The frontend source, public metadata, and lockfile are the canonical
inputs; production chunks are not committed generated source.

On 2026-12-04, using the combined release branch and Vite 8.4.1, the entry
script fell from 769.30 kB to 739.71 kB minified (233.55 to 224.59 kB gzip as
reported by Vite). The frontend uses the same shadcn class merger in application
wrappers and generated components. The offline install manifest fell from
82 paths and 2.30 MB of listed files to 10 paths and 0.88 MB. This includes HTML
and icons and is counted before compression, HTTP cache reuse or redirects.
It measures eligible resources rather than browser transfer time. Browser tests
cover delayed startup, client-side Back and opening a task link offline.

Go emits embedded files as read-only binary data. The server reads
`index.html` once at handler construction and streams other assets from `embed.FS`.

Moving the same files beside the binary would reduce the binary by roughly the
bundle size but would not remove them from the container image or Linux page
cache. A separate static-server process would add a deployment boundary and a
second runtime for traffic that browsers already cache. Keep the single
embedded artifact unless measured production scale changes this tradeoff.

Response caching is intentionally explicit:

- content-hashed `/assets/*`: `public, max-age=31536000, immutable`;
- `favicon.svg` and `site.webmanifest`: `public, max-age=600`;
- HTML and semantic SPA routes: `private, no-cache`;
- GraphQL and caller-authenticated Jobs integration: `private, no-store`;
- health and readiness: `no-store`.

[ADR-008](decisions/0008-public-activity-http-cache.md) defines the implemented
boundary for the two anonymous activity aggregates. Their fixed GET resources
use a one-hour shared-cache lifetime, a five-minute browser lifetime, content
ETags, and a one-minute stale-while-revalidate window.
The shared TTL must be the remaining lifetime of the origin snapshot so the two
cache layers cannot compound. Authenticated activity remains GraphQL with
`private, no-store`.

The service worker caches only public build files, never task data or API
responses. See [PWA cache boundaries](pwa.md). There is no server-side task-data cache. The Go server
does not dynamically compress static files; enable Brotli or gzip in the
production reverse proxy and verify the resulting `Content-Encoding` header.

## Task-loading request graph

Task data has no server-side TTL cache. Every list query reaches Vikunja, while
Apollo may keep the previous page visible during the mandatory background
refresh. A failed refresh is shown explicitly; cached rows are never presented
as a successful fresh response.

The backend minimizes critical-path waits:

- app-session route guards open the origin-bound encrypted credential without calling Vikunja;
- user, projects, and Jobs labels start concurrently;
- an unfiltered task request starts as soon as the user timezone and any
  required Jobs labels are available, without waiting for projects;
- project-filtered and Unscheduled views wait for projects because validation
  or project-title sorting requires them first;
- active-task page 1 establishes the authoritative total, then pages 2 through
  N load with at most four concurrent requests and are assembled in page order;
- within one browser GraphQL operation, identical user, project or label reads share one upstream request
  while that request is in flight. The final departing caller cancels the
  upstream request, and the result is discarded immediately, so the next
  request reads fresh Vikunja data.

The typical unfiltered Today list operation makes three Vikunja calls (`user`, `projects`,
and one `tasks` page), with metadata overlapped rather than serialized. Jobs
also needs `labels`. More task calls occur only when Vikunja reports additional
pages; no task is fetched individually.

At `APP_LOG_LEVEL=debug`, each upstream call records its HTTP method, coarse
resource, duration, and success state. Calls taking at least 500 ms and failures
are warnings at every log level that includes warnings. Tokens, filters, query
strings, task IDs, titles, and descriptions are never logged.

## Runtime limits

Set a container memory limit, then set Go's `GOMEMLIMIT` 5–10% below it. The
headroom covers memory the Go runtime does not account for. For example, a
128 MiB container can start with `GOMEMLIMIT=115MiB`; lower it only after
observing representative peak RSS and GC CPU. `GOMEMLIMIT` is a soft runtime
limit, not an application configuration variable.

Go 1.26 already derives `GOMAXPROCS` from Linux cgroup CPU limits. Do not add an
automatic `GOMAXPROCS` dependency or hard-code it in the application.

Do not expose `net/http/pprof` on the public server. Collect CPU and allocation
profiles from the checked-in benchmarks, or add a separately protected local
diagnostic listener only as an explicitly reviewed change.

## Experiment ledger

| Experiment | Result | Decision |
| --- | --- | --- |
| Stream bounded Vikunja JSON directly into `json.Decoder` | Removed `io.ReadAll` from the allocation profile and reduced decode bytes/op by 29.8% | Kept |
| Materialize active-list candidates page by page | Avoided holding a second full copy of all Vikunja tasks | Kept |
| Sort compact candidates and copy only the requested page | Reduced the active-list benchmark to 340 KiB/op and 1.49 ms | Kept |
| Load active-task pages 2 through N with bounded concurrency | Adds about 1.4 KiB and 13 small allocations to a 5000-task list, but removes sequential network waits while preserving ordered, all-or-nothing results | Kept |
| Filter Week candidates in Vikunja before pagination | Current and past weeks fetch only their due range; future weeks add earlier recurring sources through `repeat_after > 0` | Kept; verified against Vikunja 2.5 REST API v2 |
| Group Week pages directly instead of copying all tasks into an aggregate slice | Keeps bounded concurrent page loading while removing a second full task array and intermediate candidate list | Kept |
| Coalesce identical metadata reads only while in flight | Concurrent GraphQL/session work shares an upstream call without retaining data after completion | Kept; zero TTL |
| Add a server-side TTL task cache | Would reduce repeat traffic but could show completed or newly scheduled tasks as current | Rejected; Apollo performs a mandatory background refresh instead |
| Serve the Vite bundle outside the Go binary | Reduces binary size by the static asset size with equivalent image and file-cache storage and increased version-skew risk | Rejected; keep one atomic embedded artifact |
| Use `bytes.Reader` for decoded session and capability payloads | Removed one session allocation without changing token formats | Kept |
| Replace URL string join and parse with `URL.JoinPath` | Only a few hundred bytes changed on a 3.4 MiB operation; timing stayed inside noise | Reverted |
| Use `encoding/json/v2` | Go 1.26 still marks it experimental and outside the Go 1 compatibility promise | Rejected |

Re-run the same benchmark before and after each future optimization. Revert
changes whose improvement stays within measurement noise.

## MCP measurement — 2026-11-09

Uncommitted semantic-MCP revision, Go 1.27.2 linux/arm64 in the project Dev
Container. `BenchmarkMCPDiscovery` serves one fake native authorization response
per request and exercises the real SDK/adapter with an HTTP recorder. No production
latency or model-token claim follows from this fixture.

| Measurement | Full detail in mutation schemas | Compact mutation references |
| --- | --- | --- |
| tools/list wire JSON, 23 tools | 56,256 bytes | 38,085 bytes |
| Three-run ns/op range | 4,715,116–5,011,957 | 4,277,789–4,502,820 |
| B/op range | 3,177,348–3,181,309 | 2,133,537–2,145,531 |
| allocs/op range | 22,098–22,102 | 14,317–14,323 |

The schema reduction is about 32%; allocation count fell about 35%. Mutation
responses still carry task identity/version and partial/recovery outcomes; full
rule/reminder/content data remains available through get_task. Do not cache token
identity or remove native authorization to make the synthetic benchmark faster.

Reproduce:

```sh
go test ./internal/mcp -run TestDiscoveryPublishesSchemasAndIntentAnnotations -v
go test ./internal/mcp -run '^$' -bench BenchmarkMCPDiscovery -benchmem -count=3
go test -c -o /tmp/vbu-mcp.test ./internal/mcp
go run ./tests/e2e/harness measure /tmp/vbu-mcp.test -test.run '^$' -test.bench BenchmarkMCPDiscovery -test.benchtime 5s -test.cpuprofile /tmp/mcp.cpu -test.memprofile /tmp/mcp.mem
go tool pprof -top /tmp/vbu-mcp.test /tmp/mcp.cpu
```

The separate profiled run took 6.36 s, sampled peak process-tree RSS 29.3 MiB
(26 samples at 250 ms), and recorded 6.50 CPU sample-seconds. The benchmark process
includes the fake upstream, HTTP recorder and profiling overhead, not the full
application. JSON struct serialization accounted for 67.38% cumulative CPU samples;
this supports reducing repeated schemas rather than adding a credential cache.
Timing differs with concurrent validation load; allocation/wire size is stronger
comparison evidence here.

External calls: discovery and static explanations make one native MCP authorization
probe and zero task reads; malformed/JWT credentials make none. Unknown tool input
is rejected before task reads. Read/write tools add the existing bounded service
calls, plus the same authorization probe. Create readback is intentional: native
POST and GET representations differed in a version fixture. Recovery rechecks
rights, so partial writes must not be optimized into blind retries.

Existing service benchmarks above cover 5,000 candidates and recurrence. Native
E2E covers read/write/partial/denied behavior; it does not measure their production
CPU/RSS or establish a sustained-concurrency latency budget. Those remain explicit
measurement limits, not claims of zero overhead. Bounds (16 concurrent requests,
30 s lifetime, 1 MiB request, bounded pages/text) prevent unbounded adapter work.
