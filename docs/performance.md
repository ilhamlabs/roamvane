# Performance and memory

## Targets and method

Engineering targets are idle RSS below 100 MB, 20-player RSS below 200 MB, routine
local API p95 below 50 ms, initial JS below 250 KB gzip, and an image below 250 MB.
CPU, live-WebSocket load and browser memory still need separate profiling.

Run `python benchmarks/benchmark_backend.py` with backend development dependencies
installed. The script uses isolated temporary data, fake tunnel infrastructure,
100 `/api/v1/maps` requests through a persistent TestClient portal, and 20 matches
of five rounds with 20 logical players. Matches run through application use cases,
not 20 actual connected WebSockets. The API numbers exclude TCP/network overhead.
RSS includes the Python benchmark process and imported testing libraries. Python
heap delta is measured using tracemalloc after garbage collection; a single run
cannot establish long-term memory stability.

## Observed local run: 2026-12-07

Machine: Intel Core i5-8265U at 1.60 GHz, 8 logical processors. Windows 11 Home
Single Language, build 10.0.26300, AMD64. Python 3.13.14.

| Measurement | Observed |
| --- | ---: |
| RSS after service initialization | 63.11 MiB |
| RSS after 100 rounds / 20 logical players | 66.41 MiB |
| Retained Python heap delta after collection | 91.44 KiB |
| `/maps` median, in-process | 12.11 ms |
| `/maps` p95, in-process | 18.80 ms |
| Docker image size reported by Docker | 61,203,144 bytes |
| Main + React + state + home JS chunks, gzip | 97,675 bytes |

The JS figure excludes Google's external SDK and a few small shared icon chunks;
route-level chunks remain lazy. A run during concurrent builds produced a 97.57 ms
p95: these are observations on a laptop, not guarantees under arbitrary load.

`docker compose build` and `python scripts/smoke_docker.py` were also executed.
The smoke script creates an isolated non-root container with random loopback ports,
checks unconfigured startup, public/admin isolation and nonce CSP, completes a demo
match over actual HTTP, verifies history and absence of persisted panorama metadata,
and removes the container. No real provider requests or public tunnel are involved.

Remaining measurements: idle/active CPU, 20 live sockets, browser memory, sustained
multi-room load, ARM64 image size and the effect of real Google SDK behaviour.
