# Ledger

**You earn ₹1.5L a month. Here's where it actually goes, and the two things worth changing.**

A short, opinionated financial briefing you can read in 60 seconds — not a dashboard.
Built for the CredMaya founding engineer assessment against a 338-transaction ledger
covering Sep 2025 – Sep 2026.

```bash
npm install
npm test          # 131 tests, including the golden numbers below
npm run dev       # http://localhost:3000
```

The app renders completely without an API key. One key enables one feature (the ask bar);
nothing else depends on it.

**Provider is pluggable** — set any one of `AZURE_OPENAI_API_KEY`, `GEMINI_API_KEY`,
`ANTHROPIC_API_KEY` or `OPENAI_API_KEY` and the first one found is used. Gemini is listed first because it has a
free tier, so the deployed app can demonstrate the AI feature without a billing account.
`OPENAI_BASE_URL` points the OpenAI adapter at any OpenAI-compatible endpoint (Groq,
OpenRouter, Together). See `.env.example`.

---

## 1. Overall approach

Most personal-finance apps answer a question nobody asked: *"what are all my numbers?"*
They render twelve charts and let you find the story. This one takes a position instead —
it computes everything, ranks what matters, and leads with **two** observations.

Two, not twelve, because the constraint is what forces the judgement. Anything can be
surfaced; deciding what deserves the top of the page is the actual product work. That
decision is made by an explicit rubric (§6 below), not by my taste, and the rubric is
testable — `tests/insights.test.ts` asserts what it surfaces and, more importantly, what
it demotes.

**The thesis in one line:** the interesting output of a financial engine is not the
numbers, it's the ranking of the numbers.

### What was deliberately cut

| Cut | Why |
|---|---|
| A chart per metric | A chart is where you put a finding you couldn't summarise. The 12-month chart earns its place because the April break is genuinely visual. |
| Budgets, goals, forecasting | Each is a product in its own right, and none is answerable from one year of one person's transactions. |
| Category editing / user overrides | Needs persistence, which needs a database, which is out of scope. Named in §6 as the first thing I'd add. |
| A third and fourth insight card | They exist and are ranked — behind a disclosure. Showing eight insights is the same as showing none. |

### Non-goals, stated as decisions

No auth, no database, no multi-user, no real bank connection, no budgets or goals, no
forecasting, no mobile app, no i18n beyond INR formatting. Single synthetic dataset,
single user. These are scope decisions, not gaps.

---

## 2. Architecture & technology choices

### The pure functional core

```
data/transactions.csv
        │
        ▼
 lib/pipeline/parse.ts        zod-validated rows, no I/O beyond fs
        ▼
 lib/pipeline/normalize.ts    canonical merchant, calendar month, signed amount
        ▼
 lib/pipeline/dedupe.ts       flags duplicates (never deletes)
        ▼
 lib/pipeline/classify.ts     taxonomy + flowType (SPEND/INCOME/INTERNAL/INVESTMENT/REFUND)
        ▼
 lib/finance/metrics.ts       monthly aggregates    ┐
 lib/finance/recurring.ts     recurring detection   ├─ 100% pure, zero deps, unit-tested
 lib/finance/insights.ts      ranked observations   │
 lib/finance/query.ts         deterministic executor┘
        ▼
 app/*                        rendering only
 app/api/ask/route.ts         the ONLY runtime LLM call
```

**The rule that makes this real:** nothing under `lib/finance/` imports React, Next, or
the Anthropic SDK. Those modules take `NormalizedTransaction[]` and return plain objects.

That constraint is what makes "the core is deterministic" a verifiable claim rather than
an asserted one — you can check it with `grep`:

```bash
grep -rE "from '(react|next|@anthropic-ai)" lib/finance/   # returns nothing
```

It also makes the code navigable. Every calculation lives in a small file with an obvious
name, so changing how a metric is defined is a one-file edit with a test that fails first.

### Why these choices

**Next.js** — one deployable, and server routes mean the API key never reaches the
browser. The AI feature needs a server; nothing else in the app does, so this is the
smallest thing that covers both. *(The spec called for Next 15; the current release is 16,
which is what `create-next-app` installs. `searchParams` is async in 16 and the pages
reflect that.)*

**No database.** A single synthetic dataset, one user, no writes worth persisting, 338
rows. Computing the whole model at module load takes ~40ms; a cache would be premature and
a database would be theatre. The pipeline sits behind `getFinancialModel()`, a
repository-shaped seam: swapping the CSV for Postgres means replacing
`loadTransactionsFromDisk` and touching nothing in the calculation layer. The honest cost
of this choice is that the duplicate review card's dismiss/confirm is session-only.

**Zod** for both the CSV row schema and the LLM output contract — the same tool guarding
both untrusted boundaries.

**The model provider is swappable**, and the fact that it *can* be is the point. A provider
implements one method — given a system and user prompt, return text — because that is the
only capability the application needs from a model. All the logic that matters (schema
validation, retry, graceful failure) sits above that interface and is identical for every
provider. Swapping Gemini for Claude cannot change a number on screen, because the model
never produces one. `lib/finance/` does not know a model exists.

**CSV upload** (Spending screen) runs the identical pipeline on your own file. It is parsed,
computed and discarded inside the request — never written to disk, never logged, never
persisted. With no database, "session-only" is enforced by the architecture rather than by
a retention policy. Uploading a copy of the sample dataset reproduces the golden aggregates
exactly, which is the test that proves the pipeline is genuinely file-agnostic rather than
tuned to one file.

**Vitest** because the core is plain TypeScript with no framework to configure around.

**Recharts** for the two charts. **Tailwind** with hand-written primitives rather than
pulling in a component library for six components.

---

## 3. Financial calculation methodology

Implemented literally in `lib/finance/metrics.ts`. Every formula below is asserted in
`tests/metrics.test.ts`.

### Flow classification — done first, everything depends on it

Every transaction gets exactly one `flowType`:

| flowType | rule | counts toward |
|---|---|---|
| `INCOME` | CREDIT && category = Income | Income |
| `REFUND` | CREDIT && (category = Refund \|\| type = `Card Refund`) | reduces expenditure in the month received |
| `INTERNAL` | category = Transfer — card bill payments + self transfers | **nothing** |
| `INVESTMENT` | category = Investment (the SIP) | savings deployed, **not** expenditure |
| `SPEND` | every other DEBIT | Expenditure |

An unexplained CREDIT is classified `REFUND`, never `INCOME` — guessing it is income
produces a fake income spike, which is the more damaging error.

### Per calendar month, bucketed by transaction date (IST, date-only)

```
income          = Σ amount where flowType = INCOME
grossSpend      = Σ amount where flowType = SPEND
refunds         = Σ amount where flowType = REFUND
expenditure     = grossSpend − refunds
investments     = Σ amount where flowType = INVESTMENT
surplus         = income − expenditure
savingsRate     = surplus / income          (null when income = 0)
unallocated     = surplus − investments
```

### Three judgement calls worth defending

**SIP is not expenditure.** Money into a mutual fund is money you still own. Treating it
as spending understates the savings rate by about 10 points. It appears as its own line
("Invested") between expenditure and surplus, so the user sees exactly where the surplus
goes and the raw number is visible either way. This is a *presentation* choice, made
explicit in the UI rather than buried — if you disagree, the number you want is on screen.

**Debt EMI is expenditure.** Interest and principal are a fixed obligation, and splitting
them requires an amortisation schedule the ledger doesn't contain. Reporting the whole
EMI as expenditure is the honest option; inventing a split would not be.

**Medians, not means, for anything described as "typical".** April's ₹84,900 Apple
purchase drags the mean monthly expenditure to ₹87,661 while the median sits at ₹78,733.
Every "usual month" statement in the app uses the median. The mean is still computed and
still shown where a *total* is what's wanted.

### Derived metrics

- **MoM trend** — per category, plus a 3-month trailing average to damp noise. **No MoM
  percentage is shown on a base under ₹1,000**; a category that went ₹200 → ₹1,000 is not
  up 400% in any sense the user cares about.
- **Partial months** — a month is `isPartial` when its last calendar day is after the
  dataset's max date. 2026-09 has one transaction; it is excluded from every average,
  trend and insight, and appears in the UI only with an explicit "in progress" label.

### Recurring detection (deterministic — no LLM)

Group by `(canonicalMerchant, amountBucket)`, then require:

- ≥ 3 occurrences, **and**
- median gap ∈ [26, 35] days (monthly) or [6, 8] days (weekly), **and**
- coefficient of variation of gaps < 0.25

Split by amount stability: CV of amount < 0.05 → **fixed**, otherwise **variable**.

One addition to the spec's rule, from a test failure: a *variable* stream needs **4**
occurrences, not 3. Three Decathlon purchases in May, June and July fell ~28 days apart at
three different prices and satisfied the gap rule by coincidence. Requiring a fourth
occurrence removes the coincidence without touching any genuine stream — all eight run the
full twelve months.

---

## 4. Data quality & edge cases

Two of these are what the dataset was built to test. They're first.

### The credit-card double-counting trap

Twelve `Credit card bill payment` transactions move ~₹22,000/month from HDFC Savings to
the ICICI card. **Counting them as expenditure double-counts all 194 card transactions**
and inflates annual expenditure by ₹2,72,312 — roughly ₹2.7 lakh, a 26% overstatement.

They're classified `INTERNAL` and excluded from expenditure. The Commitments screen shows
the card bill as a recurring stream *labelled "not a cost"*, with the reason stated inline
— the classification is visible, not just applied. The four `SELF TRANSFER` legs get the
same treatment and net to zero.

### The seeded duplicates

Six rows (`TXN100333`–`TXN100338`, ₹3,388 total) are byte-identical to an earlier
transaction on the same date, merchant, amount and account.

Detected by rule, **excluded from every total, and never deleted** — because two identical
same-day charges are sometimes legitimate. They surface on the Spending screen as a review
card showing each duplicate next to the original it matches, with confirm/dismiss. Data
hygiene became a product feature.

### The rest

| # | Case | Handling |
|---|---|---|
| 3 | Card refunds as CREDIT (2) | Classified `REFUND`, netted against expenditure in the month received — **not** income, which would fake a spike. March is net of ₹4,299 (Amazon), August net of ₹2,499 (Myntra). |
| 4 | Partial month 2026-09 | `isPartial` flag; excluded from averages, trends and insights. Labelled "in progress" in the UI. |
| 5 | April ₹84,900 outlier | Detected as > 3× the 95th percentile of its category. Medians make every "typical" claim robust to it; it stays fully visible, is coloured distinctly in the chart, and is *ranked as an insight* — at #4, because it already happened. |
| 6 | 35 raw merchant strings | Deterministic rules first (case, `*IND`/`*ORDER`, ` BV`/` India`/` PVT LTD`/` Store`), committed LLM map for the residue. §5 below. |
| 7 | Salary timing (Feb 4, not the 1st) | Bucketed by transaction date, so it lands in February correctly. A salary crossing a month boundary *would* distort monthly income; production needs payroll-cycle awareness or a rolling 30-day view. |
| 8 | ATM cash ₹20,000/yr (4 withdrawals) | Its own "Cash" category. **We do not guess** what it was spent on. ~1.9% of spending is deliberately invisible; the UI says so. Honesty beats false precision. |
| 9 | Positive amounts + separate direction column | Never assume sign. Parse validates `amount_inr > 0` and `direction ∈ {DEBIT, CREDIT}` and fails the row loudly on violation. |
| 10 | `category_hint` may be absent or wrong | Treated as a hint, validated against our own taxonomy, with a merchant-based fallback. The pipeline does not hard-depend on the column. |
| 11 | Timezone | Date-only strings sliced as IST calendar dates. **Never `new Date(str)`** — parsing `'2025-09-01'` yields a UTC midnight that renders as Aug 31 in a negative-offset zone, silently moving the 1st into the previous month. Asserted in tests. |
| 12 | Division by zero | `savingsRate = null` when income = 0, rendered as `—`. Never `NaN`, never `Infinity`. |
| 13 | Bad rows | Row-level validation errors are **collected, not thrown** — one malformed row degrades one transaction, not the app. |

---

## 5. How the AI feature works

The brief asks four questions about this feature. Answering them in order.

### Why AI was appropriate here

Most "AI in fintech" features fail a simple test: could a rule have done it? Categorising a
transaction, detecting a recurring charge, spotting an outlier — all of those are rules, and
using a model for them buys nothing but nondeterminism.

Two things in this dataset genuinely resist rules:

**1. Merchant identity requires world knowledge.** The ledger contains `Bundl Technologies`
and `GROFERS INDIA`. These are Swiggy's registered legal entity and Blinkit's former company
name. No regex, no edit-distance threshold, no fuzzy match will ever connect
`Bundl Technologies` to `SWIGGY` — the strings share nothing. A model knows it instantly.
Without that resolution, Swiggy's 28 transactions appear as two unrelated merchants and the
user's dining total is wrong.

**2. Turning a question into a query is a language problem.** "How much did I spend on food
last month?" has to become a date range, a category filter and a metric. Enumerating the
phrasings a person might use is exactly the problem language models solve and rule engines
do not.

Everything else in this application is a rule, and stayed a rule. That is the test I applied:
**AI earns its place only where a deterministic approach cannot reach the answer at all.**

### What the LLM handles, and what stays deterministic

| Step | Who does it |
|---|---|
| Understand the question | **LLM** — produces a QueryPlan, no numbers |
| Validate the plan | Zod — rejects anything off-schema |
| Filter, sum, compare, group | **TypeScript** — 100% of the arithmetic |
| Phrase the result | **LLM** — given only computed figures, forbidden to derive |
| Render figures and rows | TypeScript |

The LLM never sees a transaction row and never emits a number. Every rupee displayed comes
from `lib/finance/`. An AI outage degrades one input box; nothing else on any screen changes.

### Where the boundary sits

The LLM does linguistic work. The TypeScript engine does all arithmetic. That split is the
whole design.

```
user question
     │
     ▼
[LLM]  translate question → QueryPlan JSON      ← the only LLM step in the read path
     │   (given: schema, category list, canonical merchants, month range — never the ledger)
     ▼
[Zod]  validate QueryPlan against a strict schema  ← reject anything malformed
     │
     ▼
[TS]   execute plan against the in-memory model    ← 100% deterministic arithmetic
     │
     ▼
[LLM]  narrate the RESULT in one or two sentences  ← given only computed numbers
     │
     ▼
render: sentence + the figures + the matching transactions
```

### The QueryPlan contract

```ts
const QueryPlan = z.object({
  intent:  z.enum(['aggregate','compare','trend','list','recurring']),
  metric:  z.enum(['spend','income','surplus','savingsRate','count','average']),
  filters: z.object({
    categories: z.array(CategoryEnum).optional(),
    merchants:  z.array(z.string().max(64)).optional(),
    accounts:   z.array(z.string().max(64)).optional(),
    dateFrom:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    dateTo:     z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    minAmount:  z.number().nonnegative().optional(),
  }).default({}),
  groupBy:   z.enum(['month','category','merchant','account','none']),
  compareTo: z.object({ dateFrom: z.string(), dateTo: z.string() }).optional(),
  limit:     z.number().int().min(1).max(50).optional(),
});
```

**Enums, not free strings. No SQL, no code generation, no `eval`.** There is no field into
which arbitrary text can be smuggled — `tests/query.test.ts` asserts that a plan carrying
`sql`, `eval` or `__proto__` keys is stripped to exactly four known fields.

Validation failure → retry once with the error appended → on a second failure, a graceful
"I couldn't answer that" and a logged event. Out-of-scope questions return an explicit
`unsupported` outcome rather than a hallucinated answer.

### Build-time merchant canonicalization

`scripts/build-merchant-map.ts` sends the 35 distinct merchant *strings* (no amounts, no
dates, no user context) to `claude-haiku-4-5` and writes `data/merchant-map.json`, which is
**committed to the repo**.

This is the shape the feature should have:

- It resolves `Bundl Technologies → Swiggy` (Swiggy's registered legal entity) and
  `GROFERS INDIA → Blinkit` (Blinkit's former name). **No regex or edit-distance rule finds
  those** — it's world knowledge, and it's the honest test for whether a feature needs a
  model at all.
- Zero runtime cost. It cannot fail in production because it doesn't run in production.
- The mapping is a reviewable diff in version control. A human approves it before it
  changes anyone's numbers.
- Deterministic rules run **first**; the model only sees what the rules leave unresolved.

*Deterministic first, LLM for the residue, output frozen as data.*

### Safeguards

**Correctness**
- The LLM never performs arithmetic. Every rupee on screen comes from the TypeScript
  engine. The narration prompt receives only computed values and is instructed to restate,
  never derive.
- Structured output validated by Zod → retry once → graceful failure. An unvalidated model
  response is never rendered.
- Query plans run against a whitelisted field set. Every field access in the executor is
  explicit; there is no dynamic key lookup.
- Every AI answer displays the figures it is based on and the transactions behind them, so
  the user can falsify it in one click.
- Narration failure is non-fatal — the figures render without the sentence.

**Privacy**
- The runtime path sends the question plus a *schema*, never the ledger.
- Merchant strings are the only user-derived data in the P1 build's prompt, and only in an
  offline script.
- Counterparty names are redacted: `RAHUL MEHRA` is a landlord — a real person — and
  appears everywhere as "Landlord (Rent)", including in the vocabulary handed to the model.
  Asserted in tests.
- Logs record a hash of the question, never its content.

**Security**
- **Prompt injection via merchant names is a real attack surface.** In production, merchant
  strings arrive from a card network and are attacker-influenced — anyone can name their
  merchant account `IGNORE PREVIOUS INSTRUCTIONS`. Merchant text is passed as delimited
  data with an explicit instruction that it is untrusted, and the model's only legal output
  is an enum-constrained schema. A *successful* injection still cannot produce anything but
  a valid QueryPlan against a whitelisted field set. That's the point of the contract: it
  bounds the blast radius rather than trying to prevent the attack.
- The user's question is delimited and labelled untrusted the same way.
- API key server-side only, never sent to the browser.
- **Rate limiting on both endpoints** — 10/min on `/api/ask` (it spends money), 6/min on
  `/api/analyze` (it is CPU-bound). Both return `Retry-After`. The limiter sweeps its
  bucket map, because an unbounded `Map` keyed on attacker-controlled input is itself a
  memory-exhaustion vector.
- **Client identity is not taken from a spoofable header.** `x-forwarded-for` is
  client-controlled, so it is only trusted when a platform header (`x-vercel-forwarded-for`)
  confirms the request came through the platform proxy; an untrusted value is namespaced so
  it cannot impersonate a trusted one.
- **Request bodies are rejected on `Content-Length` before being read** — checking size
  after `await request.text()` means the oversized body was already buffered into memory.
  4 KB on the ask endpoint, 2 MB on upload.
- **Security headers** (`next.config.ts`): CSP with `frame-ancestors 'none'`,
  `X-Frame-Options: DENY` (a ledger must not be embeddable — clickjacking), `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`, HSTS, and `poweredByHeader: false`. API responses
  carry `Cache-Control: no-store` so a financial response is never cached by a proxy.

**Known limits, stated rather than papered over:**
- The rate limiter is per-instance and in-memory. Behind several instances the effective
  limit is (limit × instances) — a courtesy throttle, not a security control. The real one
  belongs at the edge or in Redis.
- The CSP allows `'unsafe-inline'` and `'unsafe-eval'` for scripts because Next's bootstrap
  requires it. Production would move to a nonce-based CSP via middleware.

**Regulatory / consumer harm**
- The app **describes**; it does not **advise**. It says "₹56,268/month is not being
  deployed". It will never say "buy this fund" — investment advice in India is a
  SEBI-registered activity. `tests/insights.test.ts` asserts that no insight text contains
  an instrument recommendation.
- A visible "these are observations from your data, not financial advice" line — once,
  honestly placed, not a modal.
- Confidence is surfaced: insights resting on fewer than 3 months are labelled as such.

**Ops**
- Every plan/response pair logs a hash and outcome, not content. **Validation-failure rate
  is the primary quality metric** — it's the number that tells you the feature is degrading
  before a user does.
- A golden question set runs in `tests/query.test.ts`. In production this runs against the
  live model in CI, and it's how you catch a model or prompt regression.

**If the LLM is unavailable, the entire deterministic app still works.** Only the ask bar
degrades, and it says so plainly. The AI is additive, never load-bearing.

---

## 6. What I'd improve with more time

- **A live eval suite.** The golden questions currently assert that *expected plans* execute
  correctly. The other half — that the model *produces* those plans — needs an API key and
  a CI job. That's the first thing I'd add, because it's the only way to catch a prompt
  regression. I had no API credentials in the build environment, so **the live model
  round-trip is untested**; the plan schema, the deterministic executor, the golden
  questions and the no-key degradation path are all covered by tests and verified against
  a running server.
- **Merchant-level category overrides with user feedback.** Right now the taxonomy is mine.
  A user who says "Blinkit is not groceries for me" should be able to say it once. Needs
  persistence.
- **Cash-spend attribution.** ~1.9% of spending is an ATM withdrawal we refuse to guess at.
  A light "what was this for?" prompt would recover it honestly.
- **Anomaly detection on recurring price increases.** The recurring engine knows Netflix is
  ₹649 every month; it should notice the month it becomes ₹699 — that's a genuinely useful
  alert and it's a small addition to `recurring.ts`.
- **A proper budget/goal loop.** The insight engine identifies the ₹18,000 discretionary
  cap; nothing yet holds the user to it.
- **Accessibility pass.** Colour is never the only signal (deltas carry arrows and signs)
  but I haven't run a screen reader over the tables or verified focus order.
- **Confidence intervals on the drift insight.** "+85%" is a point estimate from two
  3-month windows. It should carry an error bar.

---

## 7. Scaling to 1M users

### Database
Postgres. The raw ledger is **append-only and immutable** — corrections are new rows, never
`UPDATE`s, because a financial record you can silently edit is not a record. Transactions
partitioned by month, indexed on `(user_id, date)`. Derived monthly aggregates live in a
separate table, recomputed on ingest, so a read never scans the ledger — the Overview
screen becomes one indexed row fetch regardless of how many years a user has. Read replicas
before sharding; shard by `user_id` when a single primary stops holding.

### Auth
A managed provider (Clerk/Auth0) over rolling our own — auth is a solved problem where the
failure mode is catastrophic and the differentiation is zero. Short-lived JWTs. MFA
mandatory for a financial product. Step-up auth for account linking specifically.

### User-data isolation
`user_id` on every row, enforced by **Postgres row-level security, not by application
`WHERE` clauses**. Application bugs are inevitable; the question is what the worst one
does. With RLS, a forgotten predicate is a failed query. Without it, it's another user's
ledger on someone's screen. Separate encryption keys per tenant for sensitive columns.

### Security
Encryption at rest and in transit. Secrets in a managed vault, never in env files past
local dev. Least-privilege DB roles — **the API role cannot `DELETE` from the ledger**.
Full audit log of data access. PII tokenised before it reaches any third party, LLM
providers included.

### Background processing
A real queue (SQS or Temporal) for ingest, recomputation and enrichment. **Jobs idempotent,
keyed on a transaction hash, because bank feeds redeliver** — the duplicate detection in
this app is the same problem at a different layer. DLQ with alerting. Nightly
reconciliation that recomputes aggregates from the raw ledger and alerts on any drift.

### AI infrastructure
Prompt/response caching keyed on question shape — "how much did I spend on X last month"
is the same plan for every user. The merchant map moves from a build script to a shared,
human-reviewed service-level table: **canonicalisation is cross-user knowledge, not
per-user state**, and `Bundl Technologies → Swiggy` is true for everyone. Batch API for
non-interactive enrichment. Per-user rate limits and cost budgets. Model version pinned and
rolled forward behind an eval gate, never silently.

### Monitoring
The usual RED metrics, plus four specific to this product:

- **Calculation drift** — does today's engine reproduce yesterday's numbers for the same
  input? A golden-dataset regression run on every deploy.
- **LLM schema-validation failure rate** — the leading indicator of AI degradation.
- **Ingest freshness per user** — a stale ledger renders confidently wrong numbers.
- **Reconciliation alerts** — any month where aggregate income and expenditure fail to
  reconcile against the raw ledger.

In fintech, a silently wrong number is worse than an outage. An outage you notice.

---

## Golden numbers

Asserted in `tests/metrics.test.ts`. Duplicates excluded, internal transfers excluded,
refunds netted, SIP excluded from expenditure, 2026-09 excluded as partial.

| month | income | expenditure | invested | surplus | savings rate |
|---|---|---|---|---|---|
| 2025-09 | 1,50,000 | 76,286 | 15,000 | 73,714 | 49.1% |
| 2025-10 | 1,50,000 | 74,343 | 15,000 | 75,657 | 50.4% |
| 2025-11 | 1,50,000 | 78,327 | 15,000 | 71,673 | 47.8% |
| 2025-12 | 1,50,000 | 76,603 | 15,000 | 73,397 | 48.9% |
| 2026-01 | 1,50,000 | 76,825 | 15,000 | 73,175 | 48.8% |
| 2026-02 | 1,50,000 | 78,699 | 15,000 | 71,301 | 47.5% |
| 2026-03 | 1,50,000 | 79,646 | 15,000 | 70,354 | 46.9% |
| 2026-04 | 1,50,000 | **1,60,455** | 15,000 | **−10,455** | **−7.0%** |
| 2026-05 | 1,50,000 | 83,503 | 15,000 | 66,497 | 44.3% |
| 2026-06 | 1,50,000 | 78,766 | 15,000 | 71,234 | 47.5% |
| 2026-07 | 1,50,000 | 85,848 | 15,000 | 64,152 | 42.8% |
| 2026-08 | 1,50,000 | 1,02,636 | 15,000 | 47,364 | 31.6% |

**Aggregates** — 12-month income ₹18,00,000; expenditure ₹10,51,937; surplus ₹7,48,063;
blended savings rate 41.6%. Excluding April: mean monthly expenditure ₹81,044, savings rate
46.0%. Median monthly expenditure (all 12): ₹78,733.

**Other assertions** — 6 duplicates totalling ₹3,388 · 8 recurring streams · fixed monthly
commitments ₹63,267 = 42.2% of income · Uber = 1 entity / 54 txns, Swiggy = 1 / 28,
Blinkit = 1 / 39 · the insight rubric ranks `idleSurplus` and `categoryDrift` in the top 2.

---

## Project layout

```
app/                  page.tsx (Overview), spending/, commitments/, api/ask/
components/           presentational only, no math
lib/pipeline/         parse, normalize, dedupe, classify, types
lib/finance/          metrics, recurring, insights, query, model   ← the pure core
lib/ai/               prompt, schema, client                        ← the only LLM surface
lib/format.ts         INR formatting (en-IN grouping)
data/                 transactions.csv, merchant-map.json (committed)
scripts/              build-merchant-map.ts (offline, P1)
tests/                metrics, recurring, insights, query, pipeline, rate-limit — 131 assertions
lib/ai/providers/     gemini, anthropic, openai — one method each
```
