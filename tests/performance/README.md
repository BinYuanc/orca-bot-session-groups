# Independent Chromium stress fixture

All data is synthetic. `stress-driver.mjs` serves an ephemeral loopback-only HTTP page and calls the actual local `makeApi` worker with in-memory storage and a synthetic Orca CLI (8 ms normal latency, 750 ms/100 ms for explicit slow status cases). No real Orca app, real session, account, configuration, remote service, or install is used. The server is terminated in each probe's finally block.

Run with Python 3.12 plus Playwright and a locally installed Chrome:

```powershell
python tests/performance/extreme-browser.py
python tests/performance/extreme-browser.py --bots 24 --rows 1000 --full
python tests/performance/extreme-browser.py --bots 10 --rows 500 --cpu 4
python tests/performance/feature-browser.py --cycles 21
python tests/performance/profile-switch.py
python tests/performance/virtual-deep.py
python tests/performance/flow-visibility.py
node tests/performance/worker-bench.mjs 24 1000 4 8 0 0
node tests/performance/queue-stress.mjs
```

The ordinary probe defaults to 10 Bots × 100 child sessions, 13 switches, 3 s idle and 1.5 s hidden. The full 24 × 1000 case uses 36 switches, a 1000-member group, 25 s idle and 5 s hidden. Both run real fold/expand, overview, drag, reach the last row (via scrolling), and high-speed pet pointer plus page transition. The test counts logical rows independently from materialized DOM rows; it must reach the actual bottom session rather than equate virtualization with missing data.

The feature probe defaults to 2 import/preview/confirm/select/switch/delete and wait episode cycles; `--cycles 21` performs 21. It asserts no persistence on preview, actual selected custom header pet, no dangling installed custom pack, each new wait episode emits one finite pulse, repeat rendering cannot duplicate it, and a 25-click burst opens exactly one actual target. The synthetic host deliberately does not implement Orca native export/save dialog. A full run takes the production 2.5 s status TTL per wait cycle; do not shorten TTL to make it pass.

By default each probe writes JSON and raw evidence under a newly created system temp directory (printed to stdout). `--out` can select another JSON in that temp tree; nothing is written to the source checkout. Use `--root` with an independently copied exact built candidate to avoid concurrent source edits.

Metrics are Chromium fixture observations, not production SLA: browser frame intervals from a separate monitoring RAF, application RAF separately counted, long tasks via PerformanceObserver, JS RAF handler durations, DOM count/mutations, RPC and synthetic CLI counts, GC heap snapshots. A hidden-state event is explicitly simulated because headless browser tab focus is unreliable. CPU throttling is synthetic. The probe's own monitor and Playwright accessibility checks add overhead; avoid concurrent benchmarks and compare matching parameters. A single heap increase does not prove a leak.

## Observed comparison (same synthetic scenario)

| Metric | Baseline 2f18753 | Candidate 0.4.0 |
|---|---:|---:|
| 24 × 1000 first screen | 374.4 ms | 237.8 ms |
| DOM elements on first screen | 20,229 | 836 |
| 36 Bot switches, P95 | 1,484 ms | 416 ms |
| Switch frame interval, P95 | 250 ms | 33.3 ms |
| Switch frame intervals over 50 ms | 126 | 0 |
| 10 × 500, 4× CPU throttle, switch P95 | 3,700 ms | 650 ms |
| 24 × 1000, eight hot worker reads (three-run median) | 896.5 ms | 92.6 ms |
| Storage reads in that burst | 208 | 26 |
| 10k exact reorder (five-run median) | 120.8 ms | 9.3 ms |
| 10k batch hide 500 (five-run median) | 82.0 ms | 3.5 ms |

The 1 ms CDP sampling profile over the same switch and 500 ms settling window observed `syncFlowLines` inclusive 381.19 ms → no sampled frames, `statusFor` 129.37 → 0.16 ms, and `renderPanel` 385.44 → 9.54 ms. These are samples, not exact CPU counters.

The Chrome throttled run still had 28 switch frames over 50 ms; do not call it universally 60 FPS. Baseline host contention makes the 4× comparison indicative, not a guaranteed speed ratio. Virtual windows apply per group at 200+ rows, rather than truncating results; numerous subthreshold groups and expanded overview/secondary lists are not equivalent to the exercised workload. The 25-second idle probe observed zero app RAF/Canvas/RPC/CLI/DOM updates. 21 custom-pet CRUD and 21 waiting-episode cycles passed; a real Orca host storage capacity limit remains unverified. Existing oversized configuration backup round-trip mismatch (export over 500k chars rejected by import) was reproduced separately and not silently truncated or changed.

The subsequent green ribbon short probe (24 × 1000, 20 cold/warm switches; not the same 36-switch workload above) observed switch P95 287 ms, frame P95 16.8 ms and max 33.4 ms; zero blank/identity mismatches. In the 1000-running-session flow fixture, 31 rows were mounted, 19 visible and at most 8 animated, with frame P95 16.8 ms; settings preview uses the same localized path. Switching color/speed does not rebuild the SVG, and changing flow color never changes the status glyph.

Motion-polish regression (0.4.1): the prior four 2px strokes/4px halo were replaced with one tapered filled ribbon and 1px shared curved base. Independent Chromium sampled 305 frames: head median 1.5px, tail narrows to zero, visible arc-length speed P05/P50/P95 9.473/9.479/9.501 px/s at 4.2 seconds. Reposition occurs outside the clipped visible region; 2.8s/custom color actual row and settings preview matched. The 1000-running-session fixture kept 8 animations and frame P95 16.8ms, with no continuous application RAF, interval or per-row geometry reads. White goose automatic standing frames keep body and foot anchor aligned rather than changing a large gesture; true relay action retains its target, and explicit gestures still use original images. Final representative 24 × 1000 / 20-switch probe: switch P95 266ms, frame P95 16.8ms, max 16.9ms, zero frames over 25ms, blank or wrong Bot. Four-round pointer/explicit gesture probe had no long frames; 5s idle/3s hidden application RAF, canvas and RPC all zero. Synthetic browser only; actual Orca behavior remains user-validated.
