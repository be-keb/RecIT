# TODO

- [x] Accept and validate authorized domain scope. The user can enter a hostname, explicitly confirm authorization, and see that collection is passive-only.
- [x] Collect public DNS. Query public DNS-over-HTTPS from the fixed provider only; show per-collector status, source, and collection time.
- [x] Collect public RDAP metadata. Use the fixed IANA RDAP bootstrap to select the registry endpoint; show per-collector status, source, and collection time.
- [x] Collect public certificate-transparency records. Query matching public records from the fixed source; show per-collector status, source, and collection time.
- [x] Normalize evidence. Deduplicate normalized results while preserving source links, timestamps, confidence, and verification status.
- [x] Render the report. Show the structured dashboard and consistent twelve-section report, including explicit “No data found” states and collector errors.
- [x] Export results. Provide JSON and HTML exports with methodology, provenance, timestamps, and limitations.
- [x] Document use and GitHub setup. Provide a step-by-step local use guide and instructions for creating a public GitHub repository, pushing the code, and enabling GitHub Pages for the static sample interface; explain that the live static page cannot run the Node API unless a backend host is separately deployed.
- [x] Verify and debug. Exercise valid/invalid input, authorization acknowledgement, provider failures, response-size limits, the route manifest, and a benign live-source integration; document how to rerun checks.
