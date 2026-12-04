# Warped HN recommendation roadmap

**Status on 2026-11-27:** Phase 1 is live on Top as an opt-in. Phase 3 adds
shared Jev tags and Feed insights. The initial 100-attempt pilot is complete.
Baseline revision: `8dd01a2`.

Personalized sorting will be an opt-in mode on Top. It can move stories within
the first 100 Hacker News positions and keeps every story available. Hacker News
order is the default. The browser owns ranking, interests, and feedback.
Workers AI and Jev will receive public story inputs for shared metadata only.

## Progress

| Phase                         | Status                       | Evidence required to complete                                                 |
| ----------------------------- | ---------------------------- | ----------------------------------------------------------------------------- |
| 0. Design and decisions       | Done, 2026-11-27             | Roadmap written and initial decisions confirmed                               |
| 1. Local controls and ranking | Verified locally, 2026-11-27 | Lint, type check, 17 unit tests, build, and 17 targeted browser checks passed |
| 2. Shared embeddings          | Not started                  | Preview demonstrates bounded ingestion, public metadata, and outage fallback  |
| 3. Jev labels and interests   | Ongoing tagging enabled      | 250 attempts per UTC day. Human label validation is pending.                  |
| 4. Rollout and portability    | Not started                  | Preview and production evidence, plus export and import checks                |

Update this table with dates, status, and links to the PR, test run, and
deployment as each phase moves forward. Record changes to budgets, ranking
weights, and privacy scope in the decision log. **Done** means its acceptance
checks passed. Record production enablement separately from deployment.

## Phase 1 — Local controls and ranking

- Add **HN order / For you** to Top and put reset under **Customize your topics**.
  Use `RECOMMENDATIONS_ENABLED` to control availability.
  HN order is the default for readers. Other feeds and legacy paged links
  retain HN order. Add local **More like this**
  and **Less like this** actions with undo. They do not vote on Hacker News.
- Use a versioned browser-only record keyed by HN story ID. Start with explicit
  feedback, existing Saved bookmarks, and a deterministic title-token and
  hostname baseline. Fold repeated actions into one per-story record so retries
  or rapid taps cannot stack the score. Read Saved as a source of truth so
  removing a bookmark removes its signal. Do not use passive impressions in
  the pilot. A thumbs-up and a bookmark on the same story both contribute.
  A thumbs-down takes precedence over a bookmark.
  Cap history at 1,000 stories and the serialized profile at
  200,000 characters. Reset clears recommendation data without deleting Saved
  stories. Corrupt or unavailable storage falls back to HN order.
- Keep original HN IDs separate from the displayed order. With evidence, blend
  a normalized personal score with HN rank using a personalization weight of
  up to 0.30. With no usable or differentiated evidence,
  return HN order. Use HN rank for ties. Leave positions after 100 untouched.
  Resolve any newly promoted story details via existing requests of at most
  30 IDs. Commit a fresh order on explicit refresh or a user-controlled mode
  change. A browser reload also applies current feedback. Learning during a
  read and late metadata do not move the displayed
  cards. Preserve the selected order in history snapshots, use HN item IDs for
  resume, and compute **New stories above** from upstream ranks. Stage foreground
  changes while a reader is mid-feed.
- Show a lit or unlit bulb only when there is a direct reason for the story
  moving up or down. Credit votes and bookmarks on the story first, then show
  the strongest matching title word or domain. Leave incidental shifts alone.
  When both positive signals contributed, credit both in the explanation.
  Keep the bulb in the metadata row and show its explanation below it.

### Implementation checklist

1. **Profile and scoring.** Add a versioned local profile for mode and explicit
   feedback. Read Saved from its existing store when ranking. Keep
   scoring a pure function and verify ties, positive and negative feedback,
   undo, bookmark removal, and the unchanged tail with deterministic fixtures.
2. **Opt-in controls.** Gate the mode on Top with the runtime flag.
   Add the mode switch, reset, and accessible story
   feedback. Show whether feedback was recorded and when it will affect the
   order. Keep server-rendered HN order as the fallback if storage is blocked.
3. **Feed integration.** Keep canonical HN IDs for ranks and new-story
   detection. Use display IDs for loading earlier and later slices, snapshots,
   and Home Screen resume. When For you has usable signals, reuse loaded items
   and fetch missing candidates in batches of at most 30 through the existing
   story endpoint. Keep the visible list on a failed load and allow a retry.
   Apply manual refreshes around the current story, and stage updates detected
   while the app returns to the foreground mid-feed.
4. **Verification.** Exercise both modes, disabled and enabled flag states,
   feedback persistence, duplicate-free loading, refresh recovery, back
   navigation, and Home Screen resume in desktop and mobile browser checks.
   Record test results and any device checks still outstanding in Progress.

Local verification covered the production Worker build with the flag enabled,
plus a separate flag-off smoke test with a saved For you preference. Desktop
and iPhone emulation covered order, feedback, undo, reset, append, back
navigation, refresh failures, and Home Screen resume. The pull gesture test
was mobile-only. The public preview passed a live smoke test for opt-in and
feedback. Physical iPhone verification is pending.
[Cloudflare preview](https://for-you-warped-hacker-news.fini-alring.workers.dev/)

## Phase 2 — Shared embeddings and metadata

- Evaluate early recommendations with about ten positive and negative actions.
  Compare the lexical baseline and embeddings on held-out, unrated public
  stories, including relevant titles that share no words with the feedback.
- Use a scheduled ingestion Worker with no public ingest route. Read the
  canonical HN Top IDs and process only missing or stale items. Start at most
  five story jobs per five-minute tick and 100 jobs per UTC day. Measure
  against the Workers Free CPU and subrequest limits before raising either cap.
  Batch public titles through Workers AI's 384-dimensional BGE-small model.
  Reader requests never initiate inference.
- Store public metadata only in D1. Key records by story ID and the input/model
  versions. Use D1 for atomic claims with expiring leases and a UTC-day budget
  counter. Hold at most 1,000 completed metadata rows, excluding live leases.
  Retry transient failures on later ticks with backoff. A title edit or model
  version change invalidates the affected metadata. Abort enrichment gracefully
  on exhausted quota. [Workers AI model](https://developers.cloudflare.com/workers-ai/models/bge-small-en-v1.5/) · [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- Add cacheable `GET /api/recommendations/top` with the shared version and
  metadata keyed by HN ID for the current Top 100. Fetch it only in For you
  mode. Join by ID against the reader's current snapshot. No feedback, saved
  IDs, or recommendation preferences travel in this request. Start with one
  compact int8 vector per story and cosine similarity against up to eight
  neighbors. Missing metadata falls back to the local baseline. Add a second
  vector representation or a memory cache only if measurements justify it.

## Phase 3 — Jev topics and explanations

- Adopt the proposal's stable taxonomy IDs and aliases. Pin `jev-1.14.0` for
  the pilot. Send the bounded public headline and hostname. First label broad
  topics and post kind, then evaluate subtags only in matching branches. Start
  with the proposal's 0.40 and 0.50 probability thresholds. Keep model output
  typed and validated. Keep clickbait and depth out of ranking until they show
  a useful effect on the evaluation set. [TypeSafe models and pricing](https://docs.typesafe.ai/models) · [Request rules](https://docs.typesafe.ai/api/errors)
- The approved first pilot allows 100 story attempts total, including retries,
  with up to two Jev calls per attempt. It records reported input tokens and
  estimates spend using the pinned model price. There is no dollar cutoff.
  Cron allows up to five attempts per minute while the pilot has capacity.
  Sample the live labels against human judgments and compare relevance with
  headline-only ranking. Embedding comparison remains a separate Phase 2 test.
- Story tags, topic choices, and the personal tag cloud cycle through follow,
  mute, and reset to neutral. A mute subtracts from the score and can be
  outweighed by other matches. An inherited parent preference counts once. Manual
  choices override learned weights for the topic. On tagged
  ranking, each candidate's own feedback is excluded from its similarity
  score and contributes a small direct adjustment. This lets labels and
  headings from prior feedback surface stories the user hasn't rated yet.
- **Customize your topics** opens beside the feed-order controls and contains
  topic choices, learned signals, and the personalization reset. Clearing
  requires confirmation and resets feedback and topics on the device. It leaves
  bookmarks in Saved and excludes pre-reset bookmarks from new ranking.
- **Feed insights** shows coverage, rank movements, votes on promoted stories,
  and shared Jev usage.
- The topic panel shows six signals by default, sorted by the magnitude of
  their learned scores. A signed meter shows the direction and strength of
  each signal. Thumb icons show manual preferences, and the list can expand.
- Choose topics uses single-line buttons with a hollow circle for neutral and thumbs for
  follow or mute. Topic positions stay fixed while the picker is open.
- Story rows show all available topics as lowercase hashtags, with underscores
  between words and specific tags first. On narrow screens, the tags flow onto
  another line as needed.
- The second vocabulary adds GPUs, AI inference, Formal verification, and Data
  centers as subtags. The scheduler prioritizes unclassified Top 100 stories
  and revisits entries with older labels under the same daily budget. The reader
  serves older labels until they are refreshed.
- The production reader and private scheduler were verified on 2026-11-27.
  The first 10 stories returned 12,199 input tokens, about $0.00051 at the
  published rate. Nine had tags. The first sample included a clear Space tag
  for DART, an abstention on the fantasy-map headline, and a broad Software
  development tag on the bouncing-ball prediction game. This spot check is
  descriptive and leaves taxonomy calibration open.
  [Production reader](https://warped-hacker-news.fini-alring.workers.dev/) ·
  [Release commit](https://github.com/fini/warped-hacker-news/commit/99ef4133)
- The full pilot classified 100 stories and assigned tags to 87. Jev reported
  119,033 input tokens, about $0.0050 at the published rate. The 100-attempt
  limit ended the pilot without changing the live tag catalog.
- On 2026-12-03, the owner approved ongoing tagging at 250 attempts per UTC
  day. `JEV_DAILY_STORIES` sets that limit on the enrichment Worker. Each
  attempted story uses one slot, including retries. The scheduler checks the
  current Top 100, skips stories already classified with the current vocabulary,
  and preserves cumulative usage across days. The production enrichment Worker
  runs version `fc19b87c-1a8e-4070-8da4-cdb470711738`.

### Jev client and secret

- Use Jev as the sole external decision engine for story classification. Call
  it directly from the enrichment Worker. A provider registry, model picker,
  and provider fallback are outside the initial implementation. Workers AI
  supplies embeddings only, and ranking stays on the device.
- Give only the scheduled enrichment Worker a `TYPESAFE_API_KEY` secret
  binding. Read it from the scheduled handler's `env` and pass it to a
  Worker-only client. Keep GitHub and Workers Builds credential-free for Jev.
  The reader Worker serves validated labels from D1 and needs no key.
- Use a small native `fetch` client to `POST https://api.typesafe.ai/v1/systemone`
  with bearer authentication, a fixed URL, a timeout, and redirects disabled.
  Warped Playlists already uses this server-side pattern. The System One lab
  uses the TypeSafe SDK and is a reference for structured questions and
  answers. The ingestion Worker controls retry timing and counts each attempt
  against the budget. Back off on `429` and `529`, stop the current batch on
  `401`, and keep headers, request and response bodies, and raw errors out of
  logs. [TypeSafe API quick start](https://docs.typesafe.ai/introduction/quickstart#call-it-the-api) · [TypeSafe request rules](https://docs.typesafe.ai/api/errors)
- Set the production key in Cloudflare under the enrichment Worker's **Settings**
  → **Variables and Secrets** with type **Secret**. The equivalent local
  Wrangler command, run after that Worker exists and from its own config
  directory, is `npx wrangler secret put TYPESAFE_API_KEY`. Wrangler prompts
  for the value and deploys a new version. For local live tests, use a dedicated
  test key in the enrichment Worker's ignored `.dev.vars` file. Ordinary local,
  CI, and preview runs use fixtures. [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- `JEV_ENABLED` can pause classification while keeping public tags and local
  ranking available. `STORY_TOPICS_ENABLED` controls the reader's topic feed.
  Verify with a fixture credential that the key is
  used only in the provider Authorization header and stays out of browser
  assets, responses, and logs. Exercise the missing-key path without network
  access to the provider.

Deploy the separate scheduler with
`npx wrangler deploy --config workers/enrichment/wrangler.jsonc`. Apply its D1
migrations with `npx wrangler d1 migrations apply STORY_TOPICS --remote`.
Workers Builds deploys the reader from `main`. The reader's topic endpoint
serves the same public catalog to every device and uses the edge cache.

## Phase 4 — Rollout and portability

- Test on previews with an isolated D1 database and fixtures for provider
  responses. Roll out the opt-in feature only after the budget, quality, and
  fallback checks pass. Keep an independent enrichment switch. Turning off
  enrichment reverts to the local baseline, while turning off recommendations
  reverts to HN order. Keep Google Analytics disabled.
- Add validated, versioned JSON import and export for recommendation settings
  and feedback. Keep profiles on the device and leave device sync out of scope.
  Per-user Jev scoring and passive seen/click signals are outside this rollout.
  Revisit either only after the local pilot shows a need.

## Acceptance checks

- Assert deterministic rank ties, no dropped or duplicated IDs, exact HN order
  in Off mode, and an unchanged tail after position 100.
- Cover no history, undo, bookmark removal, reset, bad storage, partial
  metadata, provider failure, and quota exhaustion. Verify concurrent ingestion
  claims and stale-lease recovery with fake providers.
- Check More stories, pull and foreground refresh, discussion back navigation,
  deep Home Screen resume within an hour, and **New stories above** across
  desktop and mobile. Exercise the physical iPhone flow before marking it
  verified. Check the interest and reason controls with keyboard navigation.
- Inspect network payloads for leaked histories, preferences, or personal IDs.
  Run the repo checks and record the Cloudflare build and live revision before
  marking a release deployed.

## Decision log

- **2026-11-27:** confirmed **For you** as an opt-in mode on Top, a Jev pilot
  limited to labeling public Hacker News stories, and versioned Markdown in
  the repository for the living roadmap.
- **2026-11-27:** confirmed Jev as the only external decision engine for the
  initial release.
- **2026-11-27:** provisioned `warped-hacker-news-enrichment` in Cloudflare and
  verified the `TYPESAFE_API_KEY` secret binding by name and type. The Worker
  has no active schedule or public URL and makes no Jev calls. Phase 2 will
  add its implementation and deployment config to the repository.
- **2026-11-27:** approved the production release of Phase 1 on Top. The
  opt-in choice keeps HN order as the default and feedback on the device.
- **2026-11-27:** the push to `main` triggered successful Cloudflare Workers
  build `c7eb6962-c9e1-40b8-b00b-26758044d637`. The production Worker reported
  revision `40df6d80`. A live mobile Chromium smoke test passed for HN order,
  opting into For you, recording feedback, and refreshing.
  [Production](https://warped-hacker-news.fini-alring.workers.dev/) ·
  [Release commit](https://github.com/fini/warped-hacker-news/commit/40df6d805c13728bd7acf8a2a2012cd9e2e46441)
- **2026-11-27:** removed the strength selector. For you uses the previous
  Light weighting and retains each reader's saved mode and feedback.
- **2026-11-27:** paid Jev activation is pending a specific budget. Use fixtures
  and the local baseline in the meantime. TypeSafe publishes context limits
  and organization-specific rate limits. Use the pilot to measure the actual
  billed input per job instead of adopting the draft's daily cost estimate.
