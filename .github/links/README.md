# Public source checks

[GitHub Actions](https://github.com/dse-alumni-project/dse-alumni-project.github.io/actions/workflows/source-links.yml) checks whether a run is due each day at 10 a.m. IST. Full checks use 30-day intervals from 31 December 2026. Delayed or failed runs are eligible on the following day. The next interval stays on the original calendar. No computer, browser session, API key or paid service is required from the maintainer.

The checker reads the public PhD, faculty and MPhil registers as JSON. It includes notices, profile URLs, CVs within their display period, thesis and award records, name and memorial sources, and shared references including the faculty photograph credits. It cannot check citations with no URL. Email addresses and telephone numbers are outside the inventory. A single check covers every citation to the same document. Page numbers and other fragments remain in the browser.

## When a link changes

* A direct 404 or 410 needs a second failed check after the first pass and a pause. DNS failures and temporary outages need evidence in successive scheduled checks plus a retry. Access restrictions, rate limits, logins, redirects to errors and inconclusive replies do not authorise a new substitution.
* Only a positive Wayback availability result for the same public URL is eligible. The checker requests the dated replay over HTTPS and checks that it responds as an archive. A PDF needs the PDF file signature. A different scheme, host, path, query or redirected replay fails validation. The checker never asks the archive to save a page.
* A verified replay replaces the displayed destination, with an archive label and the capture date in the tooltip. Citation lists retain an original link. The source register stays unchanged. Existing Wayback links are checked directly and are never nested.
* When the original works again the mapping is removed. An inconclusive original check can preserve a prior mapping for one extra cycle. Without a usable capture the original remains available. The optional index expires after 65 days. A missing or malformed index cannot prevent normal use of the directory.
* These checks establish reachability. They do not certify a document's contents, the author's identity or an affiliation. Archived pages never enter the affiliation or graduation decision process.

## Controls and recovery

The read-only job samples public pages with limits on destinations, redirects, time and bytes. It validates resolved IPs, pins connections and uses normal TLS verification. It respects robots rules and stops an origin after a rate limit. Only the URL is sent for Wayback lookup. No profiles, credentials, emails, copies of web pages or PDF files are uploaded for archiving.

The Actions summary gives counts. The source-check artifact retains public addresses and outcomes for 30 days. The publishing job checks the report against a freshly downloaded register, the current date, the original source list and the previous receipt. If fewer than 20% respond successfully or over 25% would need archives, publishing stops. The job can commit only source-archives.json and .github/links/last-run.json. It never force-pushes. A separate job requests a Pages build and checks the live index. A failed build can be retried by the daily check.

Set the repository variable DSE_LINKS_PAUSE to 1 to pause link checks, then remove it to resume. DSE_PAUSE also pauses this workflow in this repository. Run workflow with check for an audit without publishing. Use apply for a due check. To withdraw a mapping immediately, pause checks and remove that original URL from the links object in source-archives.json. If a source is permanently retired, remove it from the upstream register as well.

GitHub can disable schedules in inactive public repositories after 60 days. Each successful scheduled publication records the check even when no link changes. Review failed runs in Actions. If GitHub disables the schedule, re-enable the workflow in Actions.

## Offline tests

Run `python3 -B -m unittest discover -s .github/links` and `node --test .github/links/test-ui.cjs` at the repository root.
