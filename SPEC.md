# BUILD SPEC — CredMaya Founding Product Engineer Assessment

> **How to use this file:** This is the complete build brief. Read it end-to-end before writing code.
> Build in the order given in §13. Everything marked **P0** must ship. **P1** ships if time allows.
> **P2** is explicitly a non-goal — mention it in the README as "what I'd do next" instead of building it.
>
> Hard constraint: **5 hours total.** That includes README + deploy. Budget accordingly.
> The grading is on *judgement*, not completeness. A small, correct, opinionated app beats a large half-working one.

---

## 1. What is actually being assessed

Re-read the brief carefully. The interesting sentences are:

- *"The core financial calculations should be deterministic and should not depend on an LLM."* → They will look for a **pure, testable calculation core** with no LLM in the path.
- *"We are deliberately not defining how you should determine these."* (the two observations) → This is the **product judgement** question. The answer is not two insights; it is a **ranking framework** that produces two insights and can be defended.
- *"Be prepared to explain… what remains deterministic… what safeguards"* → The AI feature is graded on **architecture and safety**, not on being impressive.
- *"There may also be a small live modification to the application during that discussion"* → The code must be **navigable**. Small files, obvious names, no clever abstractions. You must be able to change a calculation live in 3 minutes.

So the ranked priorities are:

1. Correct, deterministic, **unit-tested** financial core with defensible edge-case handling.
2. An insight engine with an explicit, explainable **ranking rubric**.
3. An AI feature where the LLM does the *linguistic* work and the deterministic engine does *all arithmetic*.
4. A clean, calm consumer UI. Not a dashboard. Not a chart dump.
5. A README that reads like it was written by someone who has run a production system.

---

## 2. Dataset findings (verified — do not re-derive, but do assert these in tests)

`CredMaya_Founding_Engineer_Assessment_Dataset.csv` and `.xlsx` are **identical**. Use the CSV. Ship it in the repo at `data/transactions.csv`.

### Shape
- **338 rows**, 9 columns, no nulls, no duplicate `transaction_id`.
- Columns: `transaction_id, date, account, transaction_type, merchant, description, amount_inr, direction, category_hint`
- `amount_inr` is **always a positive integer**. Sign is carried by `direction` (`DEBIT` / `CREDIT`). Never assume negative amounts.
- Date range: **2025-09-01 → 2026-09-05**. That is 12 full months + a 1-transaction stub month.
- `direction`: 322 DEBIT, 16 CREDIT.

### Accounts
| account | rows | type |
|---|---|---|
| ICICI Credit Card | 194 | credit card |
| HDFC Savings | 142 | bank |
| Secondary Savings | 2 | bank |

### `category_hint` values (13)
`Groceries(65), Shopping/Entertainment(57), Transport(54), Dining(44), Utilities(24), Subscription(24), Transfer(16), Income(12), Housing(12), Debt(12), Investment(12), Cash(4), Refund(2)`

Treat `category_hint` as a **hint, not truth**. Map it through your own taxonomy so the pipeline still works on a dataset without that column.

### The 16 CREDITs — all of them matter
- **12 × ₹150,000 salary** from `ACME TECHNOLOGIES PVT LTD` (HDFC Savings). Income is flat all year. Note: Feb 2026 salary landed on **Feb 4**, not the 1st — an income-timing edge case.
- **2 × self-transfer IN** to `Secondary Savings` (₹25,000 on 2026-02-18, ₹40,000 on 2026-07-11). Both have matching OUT legs from HDFC Savings on the same date. **Must net to zero.**
- **2 × card refunds** (`Card Refund` type): AMAZON ₹4,299 on 2026-03-21, MYNTRA ₹2,499 on 2026-08-12. These are **not income**. They net against Shopping in the month received.

### Internal transfers — the double-counting trap
12 × `Credit card bill payment` from HDFC Savings → `ICICI CREDIT CARD` (~₹19.6k–₹25k, always the 22nd). If you count these as expenditure you **double-count every card transaction**. They are internal money movement, not spend.

Same for the 4 SELF TRANSFER legs.

### Seeded duplicates — 6 rows, ₹3,388 total
IDs `TXN100333`–`TXN100338` are byte-identical to an earlier transaction on the same date/merchant/amount/account:

| dup id | original | date | merchant | ₹ |
|---|---|---|---|---|
| TXN100334 | TXN100124 | 2025-10-09 | UBER | 382 |
| TXN100335 | TXN100147 | 2025-12-06 | SWIGGY | 1,018 |
| TXN100337 | TXN100193 | 2026-03-14 | UBER | 634 |
| TXN100333 | TXN100245 | 2026-07-13 | UBER | 454 |
| TXN100336 | TXN100253 | 2026-08-03 | UBER | 393 |
| TXN100338 | TXN100262 | 2026-08-28 | SWIGGY | 507 |

**Do not silently drop them.** Detect them by rule, exclude them from totals, and **surface them in the UI** as "6 possible duplicate charges — ₹3,388". That is a product feature, not just data hygiene.

### Merchant aliases — the reason the AI feature exists
Raw merchant strings contain the same real-world merchant under multiple names. String-similarity alone cannot solve the last two rows:

| canonical | raw variants | txns |
|---|---|---|
| Uber | `UBER`, `UBER BV`, `UBER*IND`, `Uber India` | 54 |
| Swiggy | `SWIGGY`, `SWIGGY*ORDER`, `Swiggy India`, **`Bundl Technologies`** | 28 |
| Blinkit | `BLINKIT`, `Blinkit Store`, **`GROFERS INDIA`** | 39 |

`Bundl Technologies` is Swiggy's registered legal entity. `Grofers` is Blinkit's former name. **No regex or edit-distance rule finds these. An LLM does, instantly.** This is the honest justification for AI in the product.

### The April 2026 outlier
`TXN100328` — **APPLE INDIA, ₹84,900, 2026-04-09**, on the credit card. It pushes April to a **negative surplus of −₹10,455** and a savings rate of **−7%**. Every "typical month" statistic must be robust to this (use median, or exclude flagged outliers), and the outlier must still be **visible** in the UI, never smoothed away.

### The real story in the data (this is what the two observations should surface)
- **Discretionary creep.** Shopping/Entertainment + Dining: ₹14,215/mo avg in Sep–Nov 2025 → **₹26,366/mo avg in Jun–Aug 2026**. An **85% rise** on flat income. Shopping alone: ₹10,884 (Sep-25) → ₹31,000 (Aug-26).
- **Savings rate decay.** 49.1% → **31.6%** over the year, with a clean downward slope once April is excluded.
- **Idle surplus.** ~₹55,000/month accumulates unallocated (surplus beyond the ₹15,000 SIP). Only ₹65,000 total was ever moved to Secondary Savings, across two transfers. Meanwhile an ₹18,000/mo personal-loan EMI is running. That is roughly **₹6.6L/year sitting still** while paying loan interest.
- Fixed monthly commitments: rent ₹28,000 + EMI ₹18,000 + SIP ₹15,000 + Airtel ₹1,499 + subs ₹768 = **₹63,267/mo (42.2% of income)**.

---

## 3. Product concept

**Working name: `Ledger`** (swap freely).

**One-line positioning:** *You earn ₹1.5L a month. Here's where it actually goes, and the two things worth changing.*

Not a dashboard. A **short, opinionated financial briefing** you can read in 60 seconds, with the ability to go deeper and to ask questions in plain English.

### Scope ladder

**P0 — must ship**
1. Deterministic pipeline: parse → normalize → dedupe → classify → aggregate.
2. All seven required metrics (income, expenditure, surplus, savings rate, category spend, MoM trend, recurring).
3. Insight engine producing a **ranked** list; top 2 displayed prominently.
4. One AI feature: **Ask-your-money** natural-language query (LLM → validated query plan → deterministic execution).
5. Three screens: Overview, Spending, Commitments.
6. Unit tests asserting the golden numbers in §10.
7. README per §12. Deployed on Vercel.

**P1 — if time allows**
8. Build-time LLM merchant canonicalization producing a **committed** `merchant-map.json` (zero runtime LLM cost, fully auditable diff).
9. Duplicate-charge review card with dismiss/confirm.
10. CSV upload to run the pipeline on your own file (client-side, session-only, never persisted).

**P2 — do NOT build. Write about it in the README.**
- Auth, multi-user, database, account linking / AA (Account Aggregator), budgets, goals, notifications, forecasting, mobile app.

---

## 4. Architecture

### Stack
- **Next.js 15 (App Router) + TypeScript (strict)** — one deployable, server routes for the LLM call so the API key never reaches the browser.
- **Tailwind + shadcn/ui** — fast, unopinionated defaults you can override.
- **Recharts** for charts.
- **Zod** for the CSV row schema *and* the LLM output contract.
- **Vitest** for the calculation tests.
- **Vercel** for deploy. `ANTHROPIC_API_KEY` as an env var.
- **No database.** Justify this explicitly in the README: single synthetic dataset, no user accounts, no writes worth persisting. The pipeline is behind a repository-shaped interface so Postgres drops in without touching the calculation layer.

### The one architectural idea to be loud about: a pure functional core

```
data/transactions.csv
        │
        ▼
 lib/pipeline/parse.ts        ← zod-validated rows, no I/O beyond fs
        ▼
 lib/pipeline/normalize.ts    ← canonical merchant, canonical date, signed amount
        ▼
 lib/pipeline/dedupe.ts       ← flags duplicates (does not delete)
        ▼
 lib/pipeline/classify.ts     ← category taxonomy + flow type (SPEND/INCOME/INTERNAL/INVEST/REFUND)
        ▼
 lib/finance/metrics.ts       ← monthly aggregates  ┐
 lib/finance/recurring.ts     ← recurring detection ├─ 100% pure, zero deps, unit-tested
 lib/finance/insights.ts      ← ranked observations ┘
        ▼
 app/*                        ← rendering only
 app/api/ask/route.ts         ← the ONLY place an LLM is called at runtime
```

**Rule: nothing under `lib/finance/` may import React, Next, or the Anthropic SDK.** Those files take `NormalizedTransaction[]` and return plain objects. This is what makes the live-modification exercise easy and what makes the "deterministic core" claim verifiable rather than asserted.

Compute once at module load (the dataset is 338 rows — no caching strategy needed) and expose a single `getFinancialModel()` that returns the whole computed object.

### Repo layout

```
/app
  /page.tsx                 Overview
  /spending/page.tsx        Spending
  /commitments/page.tsx     Recurring & fixed costs
  /api/ask/route.ts         NL query endpoint
/components                 presentational only, no math
/lib
  /pipeline/{parse,normalize,dedupe,classify}.ts
  /finance/{metrics,recurring,insights,query}.ts
  /ai/{prompt.ts,schema.ts,client.ts}
  /format.ts                INR formatting
/data
  transactions.csv
  merchant-map.json         (P1, generated + committed)
/scripts
  build-merchant-map.ts     (P1, offline)
/tests
  metrics.test.ts recurring.test.ts insights.test.ts query.test.ts
README.md
```

---

## 5. Financial calculation methodology — exact spec

Implement these definitions literally. They must be stated in the README too, because most of the grading lives here.

### 5.1 Flow classification (do this first — everything depends on it)

Every transaction gets exactly one `flowType`:

| flowType | rule | counts toward |
|---|---|---|
| `INCOME` | CREDIT && category ∈ {Income} | Income |
| `REFUND` | CREDIT && (category = Refund \|\| type = `Card Refund`) | negative spend in its category |
| `INTERNAL` | category = Transfer, i.e. card bill payments + self transfers | **nothing** |
| `INVESTMENT` | category = Investment (SIP) | savings deployed, **not** expenditure |
| `SPEND` | all other DEBIT | Expenditure |

Duplicate-flagged rows are excluded from all aggregates but retained in the dataset with `isDuplicate: true`.

### 5.2 Core metrics, per calendar month (bucket by transaction date, IST, date-only)

```
income          = Σ amount where flowType = INCOME
grossSpend      = Σ amount where flowType = SPEND
refunds         = Σ amount where flowType = REFUND
expenditure     = grossSpend − refunds
investments     = Σ amount where flowType = INVESTMENT
surplus         = income − expenditure
savingsRate     = surplus / income                      (null if income = 0)
unallocated     = surplus − investments
```

**The one judgement call to defend out loud:** SIP is **not expenditure**. Money into a mutual fund is money you still own; treating it as spending understates the savings rate by 10 points. Show it as its own line ("Invested") between expenditure and surplus so the user sees where the surplus goes. State this in the README and be ready to defend it — the interviewer may push, and the correct answer is that it's a *presentation* choice made explicit in the UI, with the raw number always visible either way.

Debt EMI **is** expenditure (interest + principal are a fixed obligation; splitting them requires an amortisation schedule you don't have).

### 5.3 Derived metrics

- **Typical month** — use the **median**, not the mean, for all "usual" statements. April's ₹84,900 makes the mean lie.
- **MoM trend** — per category, month over month, plus a 3-month trailing average to damp noise. Never show a MoM % on a base under ₹1,000; it produces meaningless 400% swings.
- **Partial months** — 2026-09 has one transaction. Flag `isPartial` when the month's last day exceeds the dataset's max date. **Exclude partial months from trends, averages, and insights.** Show it in the UI only with an explicit "in progress" label, or omit it entirely. This is a small thing that most submissions get wrong.

### 5.4 Recurring expense detection (deterministic — no LLM)

Group by `(canonicalMerchant, roundedAmountBucket)`. Classify as recurring when:

- ≥ 3 occurrences, **and**
- median gap between occurrences ∈ [26, 35] days (monthly) or [6, 8] days (weekly), **and**
- coefficient of variation of the gaps < 0.25.

Then split by amount stability:
- **Fixed** (CV of amount < 0.05): Netflix ₹649, Spotify ₹119, Airtel ₹1,499, Rent ₹28,000, EMI ₹18,000, SIP ₹15,000.
- **Variable** (recurring but fluctuating): BSES electricity ₹2,209–₹3,769, ICICI card bill ₹19,654–₹25,019.

Report for each: canonical merchant, cadence, median amount, **annualised cost**, next expected date, and first/last seen.

Expected P0 output: **8 recurring streams** (Netflix, Spotify, Airtel, BSES, Rent, EMI, SIP, Card bill). Present the card bill as an *internal transfer*, not a cost — a nice detail that shows the classification is real.

Subscriptions alone (Netflix + Spotify) = ₹768/mo = **₹9,216/yr**.

---

## 6. Financial intelligence — the two observations

**Do not hardcode two insights.** Build a small engine that generates candidates and ranks them. The rubric *is* the answer to "we want to understand your reasoning."

### 6.1 The ranking rubric

Score every candidate insight on three axes, multiply:

```
score = impactINR × confidence × actionability
```

- **impactINR** — annualised rupees at stake. The single most important axis; it stops the app from telling a person earning ₹18L/year to cancel a ₹119 Spotify subscription.
- **confidence** (0–1) — how much evidence supports it. A trend across 6+ months scores high; a single anomalous month scores low.
- **actionability** (0–1) — can the user do something this week? "Cancel unused subscription" = 1.0. "Your rent is high" = 0.2 (true, but you're not moving house because an app said so).

State in the README that this rubric deliberately demotes the "cancel your subscriptions" insight that every budgeting app leads with, because ₹9,216/yr is noise against ₹18,00,000 of income. That single sentence demonstrates more product judgement than any chart.

### 6.2 Candidate generators to implement

| generator | what it looks for |
|---|---|
| `categoryDrift` | trailing-3-month category avg vs prior-3-month, > 25% change and > ₹2,000/mo |
| `savingsRateDecay` | linear slope of savings rate over the last 6 complete months |
| `idleSurplus` | mean monthly unallocated surplus not moved to investment/savings |
| `outlierSpend` | any single transaction > 3× the 95th percentile of its category |
| `recurringWaste` | recurring streams with low usage signal or price increases |
| `duplicateCharges` | rows flagged in dedupe |
| `debtVsIdleCash` | debt EMI running concurrently with large idle balances |

### 6.3 What the rubric should surface on this dataset (assert this in a test)

**#1 — Lifestyle creep is eating your savings rate.**
Discretionary spending (Shopping + Dining) rose **85%**, from ₹14,215/mo (Sep–Nov 2025) to ₹26,366/mo (Jun–Aug 2026), on flat income. Savings rate fell **49.1% → 31.6%**. At the August run-rate this costs roughly **₹1.46L over the next 12 months** versus the earlier baseline.
*Action:* cap discretionary at ₹18,000/mo — the level held for the first seven months — to recover a ~45% savings rate.

**#2 — ₹55,000/month is sitting idle while you pay loan interest.**
Surplus beyond the ₹15,000 SIP averages ~₹55,000/mo and accumulates in a savings account; only ₹65,000 was ever moved out, in two ad-hoc transfers. Simultaneously an ₹18,000/mo personal-loan EMI is running.
*Action:* automate the sweep. Route the idle surplus toward either loan prepayment or a liquid instrument, on the same day as the salary credit.
*Careful:* phrase this as an **observation about money movement**, not as investment advice. See §7.4 — the app must never recommend a specific instrument or promise a return. "This money is not doing anything" is an observation. "Put it in an index fund" is regulated advice.

Runner-up (should rank 3rd, and it is good that it does): the April ₹84,900 Apple purchase — high impact but low actionability, since it already happened.

---

## 7. The AI feature

### 7.1 Headline feature: "Ask your money"

A single input at the top of the Overview: *"How much did I spend on food last month?"*, *"What changed between March and August?"*, *"Am I spending more on Uber than last year?"*

**The architecture is the point.** The LLM never sees raw transactions and never emits a number.

```
user question
     │
     ▼
[LLM]  translate question → QueryPlan JSON        ← the only LLM step in the read path
     │   (given: schema, category list, canonical merchant list, month range)
     ▼
[Zod]  validate QueryPlan against a strict schema  ← reject anything malformed
     │
     ▼
[TS]   execute plan against the in-memory model    ← 100% deterministic arithmetic
     │
     ▼
[LLM]  narrate the RESULT in one or two sentences  ← given only computed numbers, forbidden to compute
     │
     ▼
render: sentence + the underlying figures + the matching transactions
```

### 7.2 The QueryPlan contract

```ts
const QueryPlan = z.object({
  intent: z.enum(['aggregate','compare','trend','list','recurring']),
  metric: z.enum(['spend','income','surplus','savingsRate','count','average']),
  filters: z.object({
    categories: z.array(CategoryEnum).optional(),
    merchants:  z.array(z.string()).optional(),   // must match canonical list
    accounts:   z.array(z.string()).optional(),
    dateFrom:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    dateTo:     z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    minAmount:  z.number().nonnegative().optional(),
  }),
  groupBy: z.enum(['month','category','merchant','account','none']),
  compareTo: z.object({ dateFrom: z.string(), dateTo: z.string() }).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
```

Enums, not free strings. No SQL, no code generation, no eval. If validation fails, retry once with the error appended; on a second failure, return a graceful "I couldn't answer that — try asking about a category or a month" and log it. Out-of-scope questions get an explicit `unsupported` outcome rather than a hallucinated answer.

Use `claude-sonnet-4-6` for the plan step. Temperature 0. `max_tokens` small (the output is a short JSON object).

### 7.3 P1 feature: build-time merchant canonicalization

A script, not a runtime call: `scripts/build-merchant-map.ts` sends the **36 distinct merchant strings** (no amounts, no dates, no user context — just merchant names) to `claude-haiku-4-5-20251001`, asks for canonical groupings, and writes `data/merchant-map.json`, which is **committed to the repo**.

Why this is the right shape:
- It resolves `Bundl Technologies → Swiggy` and `GROFERS INDIA → Blinkit`, which is genuine world-knowledge no rule can supply.
- It costs nothing at runtime and cannot fail in production.
- The mapping is a reviewable diff in version control — a human can approve it before it changes anyone's numbers.
- Deterministic rules (case-fold, strip `*IND`/`*ORDER`/` BV`/` India`/` PVT LTD`) run **first**; the LLM only handles what the rules leave unresolved.

That last bullet is the sentence to say in the interview: *deterministic first, LLM for the residue, output frozen as data.*

### 7.4 Safeguards — have all of these ready, and put them in the README

**Correctness**
- The LLM never performs arithmetic. Every rupee figure on screen comes from the TypeScript engine. The narration prompt receives only computed values and is instructed to restate, never derive.
- Structured output validated by Zod; malformed → retry once → graceful failure. Never render an unvalidated model response.
- Query plans run against a whitelisted field set. No dynamic query language, no SQL, no `eval`.
- Every AI answer displays the numbers it is based on and links to the underlying transactions, so it is falsifiable by the user in one click.

**Privacy**
- Merchant strings are the only user-derived data sent to the model in the P1 build; the runtime path sends the question plus a *schema*, not the ledger.
- No account numbers, no names, no balances in prompts. Redact counterparty names in transfers (`RAHUL MEHRA` is a landlord — a real person).
- Zero-retention API settings; no prompt logging with identifiable content in production.

**Security**
- **Prompt injection via merchant names is a real attack surface.** In production, merchant strings come from a card network and are attacker-influenced — anyone can name their merchant account `IGNORE PREVIOUS INSTRUCTIONS`. Merchant text is passed as delimited data with an explicit instruction that it is untrusted, and the model's output is constrained to an enum-validated schema, so a successful injection still cannot produce anything but a valid QueryPlan.
- API key server-side only. Rate limiting per user on the ask endpoint. Cost ceiling and circuit breaker.

**Regulatory / consumer harm**
- The app **describes**, it does not **advise**. It will say "₹55,000/month is not being deployed"; it will never say "buy this fund." Investment advice in India is a SEBI-registered activity.
- Hard refusal list: specific securities, tax positions, loan recommendations, insurance products.
- A visible "these are observations from your data, not financial advice" line — once, honestly placed, not a modal.
- Confidence is surfaced, not hidden: insights derived from fewer than 3 months of data are labelled as such.

**Ops**
- Log every plan/response pair with a hash, not content. Track validation-failure rate as the primary quality metric — it is the thing that tells you the feature is degrading.
- A golden set of ~20 questions with expected plans, run in CI. This is how you catch a model or prompt regression.

---

## 8. UI specification

### Principles
Consumer app, not analytics tool. Numbers first, chrome last. One idea per screen. Dense enough to be respected, calm enough to be read.

Read `/mnt/skills/public/frontend-design/SKILL.md` before building components.

### Formatting rules — get these right, they signal care
- **Indian digit grouping**: `new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR', maximumFractionDigits:0})` → `₹1,50,000`. Not `₹150,000`.
- Large figures may abbreviate to lakhs in headline positions (`₹1.5L`), never in tables.
- Never show paise. The dataset is integer rupees.
- Month labels: `Aug 2026`.
- Deltas always carry direction and a sane baseline: `+18% vs your 6-month average`. For spending, **up is bad** — colour accordingly (and don't rely on colour alone).

### Screen 1 — Overview (`/`)
1. **Header:** "August 2026" + month selector. If the selected month is partial, an explicit "in progress" chip.
2. **The two observations** — the whole point of the app. Two cards, full width, top of page. Each: a plain-English headline, the number, one line of evidence, one concrete action. Not a carousel. Not a list of eight.
3. **This month at a glance** — four figures: Income ₹1,50,000 · Spent ₹1,02,636 · Invested ₹15,000 · Surplus ₹47,364, with a savings-rate ring at 31.6%.
4. **12-month bar chart** — income vs expenditure, surplus line overlaid. April 2026 visibly breaks the pattern; label it rather than hiding it.
5. **Ask bar** — persistent, with 3 example chips so people know what to type.

### Screen 2 — Spending (`/spending`)
- Category breakdown for the selected month with each category's MoM delta inline.
- Category → merchant drill-down using **canonical** merchants (so Uber's 54 transactions appear as one line, not four).
- A 12-month small-multiple sparkline per category — this is where the discretionary creep becomes visually obvious.
- Duplicate-charge review card (P1).

### Screen 3 — Commitments (`/commitments`)
- Fixed commitments block: ₹63,267/mo, **42.2% of income**, itemised.
- Recurring streams table: merchant, cadence, median amount, annualised, next expected.
- Variable recurring (electricity, card bill) shown separately with their range.
- Card bill payments shown as *internal transfer, not a cost* — with a one-line explanation. This is the detail that proves the classification is real.

### Empty/error states
- LLM unavailable → the entire deterministic app still works. Degrade the ask bar only. **Say this out loud in the interview:** the AI is additive, never load-bearing.

---

## 9. Data quality & edge cases — the checklist to implement and to write up

| # | Case | Handling |
|---|---|---|
| 1 | 6 exact duplicate transactions (₹3,388) | Rule: same date+merchant+amount+account+direction → flag, exclude from totals, **surface to user**. Never silently delete — same-day identical charges are sometimes legitimate, so the user confirms. |
| 2 | Credit card bill payments (12, ~₹22k/mo) | Classified `INTERNAL`. Excluded from expenditure. Prevents double-counting all 194 card transactions. |
| 3 | Self-transfers with both legs present | Both legs `INTERNAL`; net zero. Matched on same date + same amount + opposite direction + `SELF TRANSFER`. |
| 4 | Card refunds as CREDIT (2) | Classified `REFUND`, netted against category spend in the month received. **Not income** — otherwise income shows a fake spike. |
| 5 | Partial month 2026-09 (1 txn) | `isPartial` flag. Excluded from averages, trends, and insights. Shown only with explicit labelling. |
| 6 | April ₹84,900 outlier | Detected as outlier; medians used for all "typical" claims; still fully visible in the UI and ranked as an insight. |
| 7 | Merchant name variants (36 raw strings) | Deterministic normalization rules first, LLM map for the residue, frozen into committed JSON. |
| 8 | Salary timing (Feb 4 vs 1st) | Bucketed by transaction date. Note in README that a salary crossing a month boundary would distort monthly income, and that production would need either payroll-cycle awareness or a rolling 30-day view. |
| 9 | ATM cash ₹20,000/yr (4 withdrawals) | Its own "Cash — untracked" category. **Do not guess** what it was spent on. Honesty beats false precision; note that ~1.9% of spend is invisible. |
| 10 | Positive amounts + separate direction column | Never assume sign convention. Validate at parse: `amount_inr > 0`, `direction ∈ {DEBIT, CREDIT}`. Fail loudly on violation. |
| 11 | `category_hint` may be absent/wrong | Map through your own taxonomy with a merchant-based fallback. Pipeline must not hard-depend on the column. |
| 12 | Timezone | Date-only strings, treated as IST calendar dates. Never `new Date(str)` into a UTC-shifted timestamp — a classic off-by-one that moves the 1st into the previous month. |
| 13 | Division by zero | `savingsRate = null` when income = 0. Render as `—`, never `NaN` or `Infinity`. |

---

## 10. Golden numbers — assert these in tests

These are computed under the §5 methodology (duplicates excluded, internal transfers excluded, refunds netted, SIP excluded from expenditure, 2026-09 excluded).

| month | income | expenditure | invested | surplus | savings rate |
|---|---|---|---|---|---|
| 2025-09 | 150,000 | 76,286 | 15,000 | 73,714 | 49.1% |
| 2025-10 | 150,000 | 74,343 | 15,000 | 75,657 | 50.4% |
| 2025-11 | 150,000 | 78,327 | 15,000 | 71,673 | 47.8% |
| 2025-12 | 150,000 | 76,603 | 15,000 | 73,397 | 48.9% |
| 2026-01 | 150,000 | 76,825 | 15,000 | 73,175 | 48.8% |
| 2026-02 | 150,000 | 78,699 | 15,000 | 71,301 | 47.5% |
| 2026-03 | 150,000 | 79,646 | 15,000 | 70,354 | 46.9% |
| 2026-04 | 150,000 | **160,455** | 15,000 | **−10,455** | **−7.0%** |
| 2026-05 | 150,000 | 83,503 | 15,000 | 66,497 | 44.3% |
| 2026-06 | 150,000 | 78,766 | 15,000 | 71,234 | 47.5% |
| 2026-07 | 150,000 | 85,848 | 15,000 | 64,152 | 42.8% |
| 2026-08 | 150,000 | 102,636 | 15,000 | 47,364 | 31.6% |

March expenditure is net of the ₹4,299 Amazon refund; August is net of the ₹2,499 Myntra refund.

**Aggregates**
- 12-month income **₹18,00,000**; expenditure **₹10,51,937**; surplus **₹7,48,063**; blended savings rate **41.6%**.
- Excluding April: mean monthly expenditure **₹81,044**, savings rate **46.0%**.
- Median monthly expenditure (all 12): **₹78,733**.

**Category totals, 12 months** (spend only, transfers excluded, duplicates excluded)

| category | ₹ |
|---|---|
| Housing | 336,000 |
| Shopping/Entertainment | 250,564 |
| Debt | 216,000 |
| Investment | 180,000 |
| Groceries | 105,346 |
| Utilities | 53,314 |
| Dining | 42,794 |
| Transport | 25,501 |
| Cash | 20,000 |
| Subscription | 9,216 |

**Other assertions**
- Duplicate detector finds exactly **6** rows totalling **₹3,388**.
- Recurring detector finds **8** streams.
- Canonical merchant count after mapping: Uber = 1 entity / 54 txns; Swiggy = 1 / 28; Blinkit = 1 / 39.
- Insight engine ranks `categoryDrift` and `idleSurplus` in the top 2.

---

## 11. Tooling notes

- `pnpm` or `npm`, either is fine — just be consistent.
- TypeScript `strict: true`. No `any` in `lib/finance/`.
- Parse the CSV with `papaparse` at build/module load; validate every row through Zod and collect (not throw on) row-level errors so a bad row degrades one transaction, not the app.
- `.env.example` with `ANTHROPIC_API_KEY=`. Never commit a real key. Ensure the deployed Vercel app has it set, and that the app renders fully without it.
- Commit history should be legible — small commits with real messages. It gets read.

---

## 12. README requirements

They asked for seven sections. Write all seven, in this order, with real substance. Aim for something a senior engineer would read in five minutes and come away confident.

1. **Overall approach** — the "opinionated briefing, not a dashboard" thesis. Why two insights and not twelve. What was deliberately cut and why.
2. **Architecture & technology choices** — the pure-functional-core diagram from §4. Why no database. Why Next.js. Where the LLM boundary sits and why it sits there.
3. **Financial calculation methodology** — the §5 formulas verbatim, including the SIP-is-not-expenditure decision, medians over means, and the internal-transfer exclusion that prevents double counting.
4. **Data quality & edge cases** — the §9 table. Lead with the duplicates and the credit-card double-counting trap; those are the two the dataset was built to test.
5. **How the AI feature works** — the pipeline diagram from §7.1, the QueryPlan contract, LLM-vs-deterministic split, and the full safeguards list from §7.4. Include the prompt-injection-via-merchant-name point; it is the one most people miss.
6. **What I'd improve with more time** — be specific and honest. Suggested: merchant-level category overrides with user feedback; cash-spend attribution; a proper budget/goal loop; anomaly detection on recurring price increases; accessibility pass; the golden-question eval suite in CI.
7. **Scaling to 1M users** — the section they will read most carefully. Cover, concretely:
   - **Database** — Postgres, transactions partitioned by month, indexed on `(user_id, date)`; the raw ledger is append-only and immutable; derived monthly aggregates in a separate table recomputed on ingest so reads never scan the ledger. Read replicas before sharding; shard by `user_id` when a single primary stops holding.
   - **Auth** — a managed provider (Clerk/Auth0) over rolling your own; short-lived JWTs; MFA mandatory for a financial product; step-up auth for account linking.
   - **User-data isolation** — `user_id` on every row, enforced by **Postgres row-level security**, not by application `WHERE` clauses. Application bugs are inevitable; RLS makes the worst case a failed query instead of another user's ledger. Separate encryption keys per tenant for the sensitive columns.
   - **Security** — encryption at rest and in transit; secrets in a managed vault; least-privilege DB roles (the API role cannot `DELETE` from the ledger); full audit log of data access; PII tokenised before it reaches any third party, LLM providers included.
   - **Background processing** — a real queue (SQS/Temporal) for ingest, recomputation, and enrichment; idempotent jobs keyed on transaction hash, because bank feeds redeliver; DLQ with alerting; nightly reconciliation that recomputes aggregates from the raw ledger and alerts on drift.
   - **AI infrastructure** — prompt/response caching keyed on question shape; the merchant map moves from a build script to a shared, human-reviewed service-level table (canonicalisation is cross-user knowledge, not per-user); batch API for non-interactive enrichment; per-user rate limits and cost budgets; model version pinned and rolled forward behind an eval gate, never silently.
   - **Monitoring** — the usual RED metrics, plus the ones specific to this product: **calculation drift** (does today's engine reproduce yesterday's numbers for the same input?), LLM schema-validation failure rate, ingest freshness per user, and an alert on any month where aggregate income and expenditure fail to reconcile against the raw ledger. In fintech, a silently wrong number is worse than an outage — an outage you notice.

---

## 13. Build order and time budget

| # | Task | Budget |
|---|---|---|
| 1 | Scaffold Next.js + TS + Tailwind + shadcn; commit dataset | 20 min |
| 2 | `parse` + `normalize` + `dedupe` + `classify` with Zod types | 40 min |
| 3 | `metrics.ts` + tests against the §10 golden table | 40 min |
| 4 | `recurring.ts` + tests | 25 min |
| 5 | `insights.ts` rubric + test asserting the top 2 | 30 min |
| 6 | Overview screen (insight cards, glance figures, 12-mo chart) | 45 min |
| 7 | Spending + Commitments screens | 35 min |
| 8 | Ask-your-money: schema, prompt, route, result rendering | 45 min |
| 9 | README | 30 min |
| 10 | Deploy, smoke test, tidy commits | 20 min |
| | **Total** | **~5h 10m** |

If you overrun, cut in this order: the merchant-map script (P1), the Spending drill-down, the duplicate review card. **Never cut the tests or the README** — they carry more grading weight than a third screen.

---

## 14. Explicit non-goals

State these in the README so they read as decisions rather than gaps: no auth, no database, no multi-user, no real bank connection, no budgets or goals, no forecasting, no mobile app, no i18n beyond INR formatting. Single synthetic dataset, single user, five hours.

---

## 15. Sentences worth having ready for the interview

- "The calculation core is pure TypeScript with no framework or LLM imports — that constraint is what makes the determinism claim verifiable instead of just asserted."
- "The credit card bill payments were the trap. Counting them as spend double-counts all 194 card transactions and inflates annual expenditure by about ₹2.7 lakh."
- "I chose the ranking rubric before I looked at what it would surface. It demotes 'cancel your subscriptions' because ₹9,216 a year is noise against ₹18 lakh of income — that's the whole reason to have a rubric."
- "The LLM turns language into a validated query plan and turns computed numbers into a sentence. It never touches arithmetic, so an AI outage degrades one input box rather than the product."
- "`Bundl Technologies` is Swiggy and `Grofers` is Blinkit. No rule finds that. That's the honest test for whether a feature needs a model."
- "Merchant strings are attacker-influenced in production, so they're the injection surface — which is why the model's only legal output is an enum-constrained schema."
