# What was built

A record of what exists, what was verified, and what wasn't. Written to be checkable —
every claim below has a command next to it or a test that asserts it.

**Location:** `~/Desktop/assignment` · **Commits:** 8 · **Tests:** 123 passing

---

## The short version

| | |
|---|---|
| **Deterministic core** | ✅ Complete. No React/Next/SDK imports in `lib/finance/` — greppable. |
| **All 7 required metrics** | ✅ Income, expenditure, surplus, savings rate, category spend, MoM trend, recurring. |
| **Golden numbers** | ✅ All 12 months reproduce exactly, plus every aggregate and category total. |
| **Insight engine** | ✅ Ranked by an explicit rubric. Surfaces the right two; demotes the right ones. |
| **AI feature** | ⚠️ Built and unit-tested. **The live model round-trip is untested** — no API key was available. |
| **Three screens** | ✅ Overview, Spending, Commitments. |
| **Unit tests** | ✅ 123 assertions across 5 files. |
| **README** | ✅ All seven required sections. |
| **P1 extras** | ✅ All three: merchant map, duplicate review card, CSV upload. |
| **Deployed** | ❌ Not yet — needs your Vercel account. `npm run build` passes. |

---

## 1. The deterministic core

The central claim of the brief is that financial calculations must not depend on an LLM.
That's enforced structurally, not just asserted: **nothing under `lib/finance/` imports
React, Next, or the Anthropic SDK.**

```bash
grep -rE "from '(react|next|@anthropic-ai)" lib/finance/    # returns nothing
```

Those modules take `NormalizedTransaction[]` and return plain objects. That's what makes
the determinism claim verifiable, and it's what makes a live code change easy — every
calculation is in a small file with an obvious name.

**The pipeline:**

```
transactions.csv → parse → normalize → dedupe → classify → metrics/recurring/insights
                   (zod)   (merchant)  (flags)  (flowType)  (pure functions)
```

---

## 2. The golden numbers — all verified

Every figure in the brief's §10 table is asserted in `tests/metrics.test.ts` and passes.

| month | income | expenditure | surplus | savings rate |
|---|---|---|---|---|
| 2025-09 | 1,50,000 | 76,286 | 73,714 | 49.1% |
| 2025-10 | 1,50,000 | 74,343 | 75,657 | 50.4% |
| 2025-11 | 1,50,000 | 78,327 | 71,673 | 47.8% |
| 2025-12 | 1,50,000 | 76,603 | 73,397 | 48.9% |
| 2026-01 | 1,50,000 | 76,825 | 73,175 | 48.8% |
| 2026-02 | 1,50,000 | 78,699 | 71,301 | 47.5% |
| 2026-03 | 1,50,000 | 79,646 | 70,354 | 46.9% |
| 2026-04 | 1,50,000 | **1,60,455** | **−10,455** | **−7.0%** |
| 2026-05 | 1,50,000 | 83,503 | 66,497 | 44.3% |
| 2026-06 | 1,50,000 | 78,766 | 71,234 | 47.5% |
| 2026-07 | 1,50,000 | 85,848 | 64,152 | 42.8% |
| 2026-08 | 1,50,000 | 1,02,636 | 47,364 | 31.6% |

**Aggregates** — income ₹18,00,000 · expenditure ₹10,51,937 · surplus ₹7,48,063 · blended
rate 41.6% · median monthly expenditure ₹78,733 · excluding April, mean ₹81,044 and rate 46.0%.

**Also asserted** — all 10 category totals · 6 duplicates = ₹3,388 · 8 recurring streams ·
fixed commitments ₹63,267 = 42.2% · Uber 54 txns / Swiggy 28 / Blinkit 39 as single entities.

---

## 3. The two traps in the dataset

Both were handled, and both are visible in the UI rather than silently applied.

### The credit-card double-counting trap

12 bill payments move ~₹22,000/month from savings to the card. Counting them as spending
**double-counts all 194 card transactions** and inflates the year by **₹2,72,312** — a 26%
overstatement.

They're classified `INTERNAL` and excluded. The Commitments screen shows the card bill as
a recurring stream *explicitly labelled "not a cost"*, with the reason stated inline. The 4
self-transfer legs get the same treatment and net to zero.

### The seeded duplicates

6 rows (`TXN100333`–`TXN100338`, ₹3,388) are byte-identical to earlier transactions.
Detected by rule, **excluded from totals, never deleted** — because two identical same-day
charges are sometimes real. They appear on the Spending screen as a review card showing
each duplicate beside the original it matches, with confirm/dismiss.

---

## 4. The insight engine

Not two hardcoded insights — seven candidate generators feeding one rubric:

```
score = impactINR × confidence × actionability
```

**What it surfaces on this dataset:**

| rank | insight | why it ranks there |
|---|---|---|
| 1 | ₹56,268/mo sitting idle while a loan runs | High impact, high confidence, one bank instruction to fix |
| 2 | Lifestyle creep — discretionary up 85% | ₹1.46L/yr at stake, 12 months of evidence |
| 3 | Idle cash exceeds the EMI | Real, but depends on prepayment terms we can't see |
| 4 | The ₹84,900 April purchase | High impact, but **it already happened** — actionability 0.15 |
| 5 | Subscriptions | ₹9,216/yr is noise against ₹18L income |
| 6 | Duplicate charges | Surfaced, but ₹3,388 shouldn't lead |

**The demotions are the point.** A rubric that can't say "don't lead with cancel-your-
subscriptions" isn't doing any work. `tests/insights.test.ts` asserts the demotions
explicitly, not just the top two.

---

## 5. The AI feature — and its honest status

**Architecture:**

```
question → [LLM] QueryPlan → [Zod] validate → [TS] execute → [LLM] narrate
```

The LLM never does arithmetic and never sees a transaction row. Its only legal output is an
enum-constrained schema. `tests/query.test.ts` asserts that a plan carrying `sql`, `eval`,
or `__proto__` keys is stripped to exactly four known fields.

**Safeguards implemented:** retry-once-then-degrade · rate limiting · hashed logging ·
landlord name redacted everywhere including the model's vocabulary · untrusted-input
delimiting for both merchant strings and the question · no-instrument-recommendation
asserted by test.

### ⚠️ What is NOT verified

**The live model round-trip was never executed.** There were no API credentials in the
build environment. What that means precisely:

| | status |
|---|---|
| QueryPlan schema rejects malformed/hostile input | ✅ tested |
| Executor produces correct numbers from a plan | ✅ tested, 6 golden questions |
| Graceful degradation with no API key | ✅ verified against a running server |
| **Model actually produces valid plans from real questions** | ❌ **untested** |

**This is the one thing you should test before submitting.** Add your key to `.env.local`,
restart, and click an example chip on the Overview.

---

## 6. Things the tests caught

Three bugs that would otherwise have shipped. Each is a case where writing the assertion
first changed the implementation.

**1. A false recurring stream.** Three Decathlon purchases in May/June/July fell ~28 days
apart at three different prices and satisfied the gap rule *by coincidence*, producing 9
streams instead of 8. Fix: variable-amount streams need 4 occurrences, not 3. No genuine
stream is affected — all eight run the full year.

**2. Idle surplus used a mean.** April's negative month dragged it to ₹47,339 when the
typical month is ₹56,268. The brief's own §5.3 says use medians for anything described as
"typical" — the generator wasn't following the rule the spec set.

**3. The double-counting figure was wrong.** It read `median × 12` = ₹2,69,760 rather than
the actual sum of the twelve payments, ₹2,72,312. Now correct in both the app and the
README, locked by a test.

Plus one UI bug found by looking at a screenshot: Cash (4 ATM withdrawals all year) was
flagged "above its 3-month average" because most of its months are ₹0. The flag now
requires a category to appear in two-thirds of months.

---

## 7. Design

Rebuilt after the first pass looked flat and templated.

- **Type** — Fraunces (display), Inter (body), JetBrains Mono (tabular data). Three roles,
  not one font doing everything.
- **Colour** — ink-blue ground with a copper accent, deliberately not the green every
  finance app uses. Semantic colours (critical/positive) kept separate from the accent, so
  "this rose" never reads as "this is branded".
- **Hierarchy** — the glance band has *one* lead figure (Spent) with the rest supporting,
  on a shared baseline. Previously four equal numbers with nowhere for the eye to land.
- **Numbers** — Indian digit grouping throughout (₹1,50,000, never ₹150,000), tabular
  figures so columns align, no paise.
- **Direction is never colour alone** — every delta carries an arrow and a sign.

---

## 8. What is not done

| | |
|---|---|
| **Live LLM test** | No API key was available. See §5. |
| **Deployment** | Needs your Vercel account. Build passes; run `npx vercel`. |
| **Persistence** | Duplicate dismiss/confirm is session-only — no database, by design. |
| **P2 items** | Auth, multi-user, budgets, forecasting — explicitly out of scope, written up in the README instead. |

---

## 9. How to verify any of this yourself

```bash
cd ~/Desktop/assignment

npm test        # 123 assertions, including every golden number
npm run build   # strict TypeScript, production build
npx eslint .    # clean
npm run dev     # http://localhost:3000

# the determinism claim, checkable in one line:
grep -rE "from '(react|next|@anthropic-ai)" lib/finance/
```

---

## 10. Where things live

```
lib/finance/          the pure core — metrics, recurring, insights, query, model
lib/pipeline/         parse, normalize, dedupe, classify
lib/ai/               prompt, schema, client — the only LLM surface
app/                  three screens + two API routes
tests/                123 assertions across 5 files
data/                 transactions.csv, merchant-map.json (committed)
README.md             the seven required sections
```

**For the live-modification exercise:** every calculation is one small file under
`lib/finance/`. Changing how SIP is treated is one line in `lib/pipeline/classify.ts`;
`npm test` will tell you immediately what it moved.
