# Domain Intel — Passive OSINT Workbench

A small defensive tool for reviewing selected public records associated with one authorized hostname. It collects DNS-over-HTTPS, public RDAP metadata, and certificate-transparency data, then displays source-cited, timestamped observations and exports JSON or HTML.

## Safety and scope

Use this only for a domain you are authorized to review. The app requires an explicit acknowledgement before it sends any lookup. It queries fixed public metadata providers; it does not connect to the target website or its IP addresses, resolve discovered hosts for follow-up, scan ports, enumerate paths, exploit vulnerabilities, brute-force names or credentials, access accounts, or fetch arbitrary user-supplied URLs. The hostname must be a fully qualified public domain, not a URL, IP address, local name, or reserved suffix. Public records can be incomplete, stale, or incorrectly associated; they are not proof of ownership or evidence of a vulnerability. Review the cited evidence yourself.

The app intentionally avoids collecting RDAP contact/entity details. This first version is stateless and has no database, account system, or scan-history feature. It is not an exhaustive view of “everything” about a website and should not be described as a penetration test.

## Requirements

- Node.js 18 or newer (Node 20 LTS recommended)
- Internet access to the three public metadata sources

No npm package installation is needed; the app uses Node's built-in modules. There are no API keys.

## Run locally

1. Install Node.js 20 LTS from [nodejs.org](https://nodejs.org/) if it is not already installed.
2. Download or clone this project, then open a terminal in its folder.
3. Start it with `npm start` (equivalently, `node server.js`).
4. Open `http://localhost:3000` in your browser.
5. Enter only a hostname such as `example.org`, check the authorization acknowledgement, and choose **Run public lookup**.
6. Review each collector's status, the timestamps, evidence links, and the limitations before interpreting results. Use the evidence search and type filter to narrow the table.
7. Choose **Export JSON** for structured data or **Export HTML** for a portable report.

The server reports individual source errors in the report; a single unavailable provider does not discard successful results from other providers. If all providers fail, check internet access and try again later. The free public sources may rate-limit requests.

## Test and debug

From the project folder, run `npm test`. The tests cover hostname validation, the authorization gate, fixed source hosts, evidence de-duplication, collector error isolation, and basic result normalization. Run `npm start` and verify the page is available at `http://localhost:3000`. To debug a lookup, inspect the collector's displayed HTTP/source error and verify the same public source is reachable from your network; do not work around provider limits with aggressive retries. The `PORT` environment variable can select another local port.

## Step-by-step: put this project on GitHub

1. Sign in to GitHub and select **New repository**.
2. Name it `domain-intel`, set visibility to **Public** if you want others to see it, and choose **MIT License** (the repository also includes `LICENSE`). Do not add a second README if GitHub offers that option; this project already has one.
3. Install Git, open a terminal in the project directory, and inspect its existing remotes with `git remote -v`. If the directory is not already a Git repository, run `git init`. Do not replace an existing `origin`; add a separate remote named `github`:

   ```bash
   git add .
   git commit -m "Build passive domain intelligence MVP"
   git branch -M main
   git remote add github https://github.com/YOUR-USERNAME/domain-intel.git
   git push -u github main
   ```

4. Replace `YOUR-USERNAME` with your GitHub username. If Git prompts for credentials, complete GitHub's browser/device sign-in; do not put a password or token in the repository or command history.
5. Refresh the repository page and check that the files and `LICENSE` appear. For future updates, run `git add .`, `git commit -m "Describe your change"`, and `git push github main`.

This creates a separate GitHub copy; it does not change which repository the managed website uses for its own checkpoints.

## Step-by-step: enable the GitHub Pages demo

1. Push the project to the public GitHub repository as described above.
2. Open the repository's **Settings → Pages** page.
3. Under **Build and deployment**, choose **GitHub Actions** as the source.
4. The included `.github/workflows/pages.yml` workflow publishes the static files from `public/` whenever `main` is updated. If GitHub asks for Pages permissions, allow the workflow to deploy Pages.
5. Open the repository's **Actions** tab, select the Pages workflow, and wait for a successful deploy. Open the Pages URL shown by GitHub.
6. On that static demo, choose **Load sample report**. It uses invented example values, clearly marks the report as illustrative, and sends no lookup requests.

GitHub Pages cannot run the Node.js API, so the Pages demo does not perform live DNS/RDAP/certificate lookups. For actual collection, run the app locally as described above or separately deploy `server.js` to a Node-capable service and connect the frontend to that API with narrow access controls, HTTPS, appropriate CORS policy, and rate limits. Never expose an open proxy or accept arbitrary lookup URLs.

## What each source contributes

- Google Public DNS-over-HTTPS: A, AAAA, CNAME, MX, NS, TXT, SOA, and CAA answers for the submitted hostname.
- RDAP: the fixed IANA RDAP bootstrap identifies the public registry service for the domain's suffix; the app requests domain-level registration events, status values, handle, and nameserver names from that registry. Contact/entity data is omitted.
- crt.sh: public certificate-transparency names associated with the submitted hostname; a certificate entry or name alone does not demonstrate current control.

Each result retains its evidence URL, collection timestamp, confidence label, and explicit non-ownership verification status. The dashboard includes empty states for sources that returned no records.

## Project layout

- `server.js` contains hostname validation, fixed-source lookup handlers, normalization, static serving, and the API.
- `public/index.html`, `public/styles.css`, and `public/app.js` implement the dashboard.
- `test/server.test.js` contains Node's built-in test suite.
