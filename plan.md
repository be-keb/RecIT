# Domain Intel — Plan and Design

## Product and implementation

Build a passive, defensive domain intelligence dashboard for an authorized hostname. The Node.js server uses built-in modules only and exposes one same-origin POST API. It validates hostnames, rejects IP literals and internal/local names, requires the UI's authorization acknowledgement, and queries only fixed public providers: Google DNS-over-HTTPS, RDAP bootstrap data and rdap.org, and crt.sh. Provider requests have timeouts, bounded response sizes, no redirects, and independent failure handling. There is no arbitrary URL fetch, shell execution, active probing, scanning, brute force, login attempt, or exploit logic.

The browser renders a fixed report structure for scope/methodology, domain and DNS, assets/certificates, metadata, observations, correlation and appendix. Findings retain evidence URLs, timestamps, confidence, and verification status; de-duplicate deterministically; distinguish empty results from failed or skipped collection. Search and filters operate on collected results. JSON and HTML exports are client-side and include the source, limits, and collection timestamp. The service is stateless; no database, user account, or third-party API key is needed.

## Project structure

- `server.js`: Node HTTP server, static-file delivery, safe hostname validation, bounded fixed-source collection, normalization, report response.
- `public/index.html`: semantic application shell and report sections.
- `public/styles.css`: responsive dark intelligence-console styling.
- `public/app.js`: form, progress/status, rendering, filtering, and exports.
- `public/manus-routes.json`: declared page routes.
- `README.md`: scope, safety, local setup, usage, troubleshooting, testing, and GitHub publication walkthrough.
- `plan.md`, `TODO.md`: implementation decisions and outcome status.

## Design

Three styles considered: Evidence-led Intelligence Console (0.08); archival field notebook (0.06); restrained signal-room console (0.04). Chosen: Evidence-led Intelligence Console.

- **Design Movement:** evidence-first intelligence workstation, informed by restrained editorial dashboards rather than neon hacker tropes.
- **Core Principles:** provenance is visible; empty and failed are distinct; calm hierarchy; authorization and limitations are always explicit.
- **Color Philosophy:** warm off-white typography on deep graphite surfaces, with muted cyan for links and restrained amber for attention; color never substitutes for status text.
- **Layout Paradigm:** narrow navigation rail, broad report canvas, and a persistent scope/status column; tables are full-width, not card-grid-first.
- **Signature Elements:** evidence-source chips; numbered report sections; a small crosshair/target wordmark.
- **Interaction Philosophy:** one deliberate scope acknowledgement before lookup; progress follows actual collector states; filters never hide provenance.
- **Animation:** quick, subtle opacity/height transitions only; reduced-motion preference respected; no fake progress timers.
- **Typography System:** system sans for interface, system monospace for hostnames, IDs, and records; compact labels and readable report body.
- **Brand Essence:** an explainable public-records workbench for authorized defenders; precise, calm, accountable.
- **Brand Voice:** direct, evidence-bound microcopy. Examples: “Public records only. No target probing.” “Every observation keeps its source.”
- **Wordmark & Logo:** compact wordmark “DOMAIN / INTEL” with a simple outlined crosshair mark.
- **Signature Brand Color:** subdued cyan `#70C9C5`.
