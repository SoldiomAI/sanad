# Early signals for the First Alert PWA

This is an additive integration kit for SoldiomAI/sanad, reviewed alongside main at b1d1703d9193cf9a90b57a6d93e81933d6ef1e62. The independent review page lives in `sanad-v2/index.html`. The patch contains only new paths. There are no edits to esnad.html, vercel.json, the manifest, the service worker, workflows, or publishing jobs.

## Use only the backend

The backend needs these files together.

- `api/esnad-feed.js`, `api/_esnad-wire.js`, `api/_esnad-live.js` and `api/esnad-quakes.js`
- `esnad-ui/model.js` and `esnad-ui/signals.js` (shared CommonJS and browser modules)
- The five backend JavaScript test files in `tests/`

Use the existing Vercel Node runtime. No additional npm dependencies or API keys are required. The UI, Python collector and docs are optional. Keep this queue separate from the PWA's existing trusted alerts and state.

## Review the patch on a new branch

Run from a clean checkout of the SANAD repository. Both alternatives below assume a new local branch. Skip the switch command if already on the review branch. Use the two patches in order or only the first one for a backend review.

```sh
git switch -c chatgpt/early-signals
git apply --check /path/to/01-backend.patch
git apply --index /path/to/01-backend.patch
node --test tests/esnad*.test.js
git diff --cached --stat

# Optional review page and manual collector
git apply --check /path/to/02-review.patch
git apply --index /path/to/02-review.patch
python3 -B -m unittest discover -s tests -p 'test_esnad_sources.py'
git diff --cached --name-status
```

All entries should be additions. Stop on a path collision, review differences and resolve them on the new branch. No production routing change is required for the backend. The review page relies on the existing assets/world.svg, icons and IBM Plex Arabic fonts. Vercel can serve the directory at /sanad-v2/. The isolated preview redirects its own root to this path. That preview-only redirect is excluded from both patches.

## Consume the signal engine in the existing 23 screens

Load `/esnad-ui/model.js` then `/esnad-ui/signals.js` as ordinary scripts before the adapter call. They define window.Esnad and window.EsnadSignals. They create no UI, send no alerts and register no service worker. Node callers can require the same modules. The following example can be attached to the PWA's existing polling lifecycle.

```js
async function readCandidateQueue() {
  async function get(path) {
    try {
      const response = await fetch(path, {
        cache: 'no-store', signal: AbortSignal.timeout(9000)
      });
      return response.ok ? await response.json() : null;
    } catch { return null; }
  }
  const [feed, earthquakes] = await Promise.all([
    get('/api/esnad-feed'), get('/api/esnad-quakes')
  ]);
  return {
    ...window.EsnadSignals.forPwa(feed, earthquakes, Date.now()),
    health: feed?.health ?? []
  };
}
```

Use a visible-tab check every 60 seconds and prevent overlapping requests. Replace the review queue on each successful refresh. Re-evaluate expiry on resume and on failure. Avoid query parameters because both endpoints reject them. The API response uses a shared 60-second CDN cache. A 60-second client timer does not establish detection speed. Requests run on demand.

- `GET /api/esnad-feed` returns version 1, checked in Unix milliseconds, health, items, and signals. Each signal carries itemId, at, expiresAt, reasons, status and point. Join itemId to items[].id. Use the adapter for display freshness checks.
- `GET /api/esnad-quakes` returns an ISO updated time and USGS M4.5+ events from the last day. Events use an ISO at time. The review queue uses the latest six hours.
- `forPwa` returns alerts, newsFresh and seismicFresh. Each alert has a namespaced ID, title_ar (original text, which may be non-Arabic), title_en when available, ISO timestamp, expires_at, source_primary, url_primary, evidence, link_count, countries, tags, reasons and review_status. Render headlines with textContent and dir=auto. The feed exposes an observation time, publication time or event time via evidence[].mode. These do not measure first detection by the operator.
- Review statuses are review, social, conflict and sensor. No automatic escalation, severity, dispatch, push, or claim of independent confirmation is included. Never pass these candidates to legacy enrichAlertClient. It can fill missing locations and assign push flags. Render only validated point geometry for USGS events. Exclude all other rows from distance, radius and map pin logic. Country labels are mentions.
- Responses over five minutes old are excluded from the adapter, including stale successes returned by an existing service worker. Surface each source's age separately. A recent API check can still return older source material.
- Matching uses Arabic and English terms for safety, maritime incidents, infrastructure disruptions, natural hazards and cyber incidents. Headline rules can both miss and overselect stories. Exact long titles or matching URLs can be grouped. No cross-language semantic identity or publisher independence is assumed.

## Inputs and limits

Direct title feeds are [Sky News Arabia](https://www.skynewsarabia.com/web/rss), [Al Jazeera Arabic](https://www.aljazeera.net/aljazeerarss) and [Asharq Al-Awsat](https://aawsat.com/feed). Kuwaiti feeds include [Kuwait News](https://www.q8news.com/feed/), [Sarmad](https://sarmad.com/feed/), [The Times Kuwait](https://timeskuwait.com/feed/) and [Berwaz](https://berwaz.com.kw/feed/). The adapter also reads [ESNAD Live](https://www.isnad.news/api/live_feed), [SANAD public data](https://github.com/SoldiomAI/sanad-data/tree/main/daily) and [USGS summaries](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php). Check publisher terms before broader distribution. No commercial data license is included.

`pipeline/esnad_sources.py` is an optional manual collector. It emits JSON to stdout only. No job starts it and the preview does not ingest its output. It validates Telegram message permalinks and publication times, checks a local X cache and optionally reads YouTube channel IDs from SANAD_YOUTUBE_CHANNEL_IDS. Tests use fixtures. Platform access and future availability are unverified.

For operational validation, record publisher timestamp, first server receipt, first analyst review and subsequent confirmation separately. Measure median and 95th-percentile delay, missed events, duplicate rate and analyst-confirmed precision against a labelled comparison set. The preview does not claim to outperform news channels.

## Review workspace

The reference workflow is [Dataminr First Alert](https://www.dataminr.com/products/first-alert/). The implementation uses the project atlas, fonts and public inputs listed above. There is no dependency on a licensed Dataminr service. The sources in the pilot do not establish any latency advantage over TV or wire news.

At /sanad-v2/ the regional view includes Kuwait, the rest of the GCC, Iraq, Iran, Yemen and maritime topics. The default window is 24 hours. The global tab includes all available regions in that window. Country totals use feed metadata or title mentions. Clicking a country filters the list. Tapping the connection indicator exposes each input's last data timestamp and count before merging. Topic, geographical and signal filters compose with free text. Early signals expire after six hours. The browser recomputes eligibility on refresh and resume.

The optional /esnad-ui/related.js module compares substantive headline phrases within 12 hours. It preserves separate reports. Similar writing cannot establish whether two accounts are independent. Translations, dates and source labels can inherit upstream errors. The language control switches the UI and selects the alternate title when the feed supplies one. The source timeline lists evidence for an item, not a verified incident history.

Saved reports and keywords stay in local storage in the preview origin. They do not sync to a user account. A watchlist banner appears when a future poll finds a matching new item from the last hour. No background worker, email, SMS or push integration is enabled. Clicking a row sets #alert/{item.id}. Reloading selects that item when retained in the feed or the device's saved list. External sharing uses the linked source directly so it does not propagate preview authorization. Event deep links in the existing production service worker are untouched.

Briefs contain up to twelve selected headlines and links with optional notes. The draft lasts only for the current browser page. Export uses the operating system's print dialog, or copy the text with its links. For a later integration keep preview drafts, source names, timestamps and verification state together.
