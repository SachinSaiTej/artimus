# Starter templates

Six classic system-design problems as AAL 1.1 documents. Each includes one
peak-traffic scenario that the design handles without saturating, so you can
open it, press **Simulate → Run**, then start breaking things.

| File | System | What to look at |
|---|---|---|
| `ecommerce-platform.aal.json` | E-commerce platform | Browse/search/cart/checkout traffic shares; checkout decoupled by a queue |
| `url-shortener.aal.json` | URL shortener | 95% cache hit ratio; fail the cache and watch the URL store saturate |
| `social-feed.aal.json` | Social media feed | Fan-out-on-write into a timeline cache |
| `ride-hailing.aal.json` | Ride-hailing backend | Location pings dominate; geo index in a cache |
| `video-streaming.aal.json` | Video streaming | CDN absorbs ~97% of video bytes; async transcoding |
| `order-management.aal.json` | Order management | Slow external payment provider — a deliberate single point of failure |

These are identical to the copies bundled in the app
(`apps/web/src/assets/templates/`); a unit test enforces it. Load them in the
dashboard (**Templates**) or with **Import JSON**.

Capacities, latencies, and availabilities are illustrative teaching numbers, not
benchmarks of any real product.
