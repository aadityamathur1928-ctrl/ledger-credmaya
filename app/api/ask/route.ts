import { NextResponse } from 'next/server';
import { getFinancialModel } from '@/lib/finance/model';
import { executeQuery, planVocabulary } from '@/lib/finance/query';
import { isUnsupported, QueryPlanSchema } from '@/lib/ai/schema';
import { planSystemPrompt, planUserPrompt, narrateUserPrompt, NARRATE_SYSTEM } from '@/lib/ai/prompt';
import { requestPlan, narrate, isLlmConfigured, LlmUnavailableError, activeModelLabel } from '@/lib/ai/client';
import { createHash } from 'node:crypto';
import { rateLimit, clientKey } from '@/lib/rate-limit';

/**
 * The ONLY place an LLM is called at runtime.
 *
 *   question -> [LLM] QueryPlan -> [Zod] validate -> [TS] execute -> [LLM] narrate
 *
 * Every rupee in the response comes from executeQuery. The narration step receives
 * computed numbers only and is instructed to restate, never derive.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** This endpoint spends money on every call, so it is the more tightly limited of the two. */
const MAX_PER_MINUTE = 10;

/** Reject an oversized body before parsing it. */
const MAX_BODY_BYTES = 4_000;

/** Log a hash, never content. A financial question is itself sensitive. */
function fingerprint(s: string): string {
  return createHash('sha256').update(s).digest('hex').slice(0, 12);
}

export async function POST(request: Request) {
  const limit = rateLimit(clientKey(request), MAX_PER_MINUTE);
  if (limit.limited) {
    return NextResponse.json(
      { outcome: 'error', message: 'Too many questions in a row. Try again in a minute.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfter) } },
    );
  }

  // Check the declared length before reading, so an oversized body is never buffered.
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return NextResponse.json({ outcome: 'error', message: 'That request is too large.' }, { status: 413 });
  }

  let question: string;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ outcome: 'error', message: 'That request is too large.' }, { status: 413 });
    }
    const body = JSON.parse(raw);
    question = typeof body?.question === 'string' ? body.question.trim() : '';
  } catch {
    return NextResponse.json({ outcome: 'error', message: 'Invalid request body.' }, { status: 400 });
  }

  if (!question) {
    return NextResponse.json({ outcome: 'error', message: 'Ask a question first.' }, { status: 400 });
  }
  if (question.length > 500) {
    return NextResponse.json(
      { outcome: 'error', message: 'That question is too long — try a shorter one.' },
      { status: 400 },
    );
  }

  // The AI is additive, never load-bearing: without a key the rest of the app is untouched.
  if (!isLlmConfigured()) {
    return NextResponse.json(
      {
        outcome: 'unavailable',
        message:
          'Ask is not configured on this deployment (no model API key set). Every figure elsewhere in the app is computed locally and is unaffected.',
      },
      { status: 503 },
    );
  }

  const model = getFinancialModel();
  const vocab = planVocabulary(model);
  const qid = fingerprint(question);

  try {
    const { output, attempts } = await requestPlan(planSystemPrompt(vocab), planUserPrompt(question));

    if (isUnsupported(output)) {
      console.info(JSON.stringify({ event: 'ask.unsupported', qid, attempts }));
      return NextResponse.json({
        outcome: 'unsupported',
        message:
          "I couldn't answer that from your ledger — try asking about a category, a merchant or a month.",
        reason: output.reason,
      });
    }

    // Re-validate before execution. Defence in depth: the executor only ever sees a parsed plan.
    const plan = QueryPlanSchema.parse(output);
    const result = executeQuery(model, plan);

    // Narration is best-effort. If it fails the figures still render.
    let answer: string | null = null;
    let narrateError: string | null = null;
    try {
      answer = await narrate(NARRATE_SYSTEM, narrateUserPrompt(question, plan, result));
      // An empty string is a failure too: the figures render, but silently losing the
      // sentence should not look like success.
      if (!answer.trim()) {
        answer = null;
        narrateError = 'empty response';
      }
    } catch (e) {
      // Narration is best-effort — the computed figures still render without it — but
      // the reason must be recorded, or a production-only failure is invisible.
      narrateError = e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300);
      console.warn(JSON.stringify({ event: 'ask.narrate_failed', qid, error: narrateError }));
    }

    console.info(
      JSON.stringify({ event: 'ask.ok', qid, attempts, intent: plan.intent, metric: plan.metric, matched: result.matchedCount }),
    );

    return NextResponse.json({
      outcome: 'ok',
      answer,
      // Surfaced so a narration failure is diagnosable rather than a silent null.
      narrateError,
      // Shown in the UI so the user can see which model wrote the sentence.
      model: activeModelLabel(),
      plan,
      result: {
        value: result.value,
        unit: result.unit,
        groups: result.groups,
        comparison: result.comparison,
        matchedCount: result.matchedCount,
        explanation: result.explanation,
        // The rows behind the number, so the user can falsify the answer in one click.
        matched: result.matched.map((t) => ({
          transactionId: t.transactionId,
          date: t.date,
          merchant: t.canonicalMerchant,
          category: t.category,
          amount: t.amountInr,
          direction: t.direction,
          account: t.account,
        })),
      },
    });
  } catch (e) {
    if (e instanceof LlmUnavailableError) {
      return NextResponse.json({ outcome: 'unavailable', message: 'Ask is not configured.' }, { status: 503 });
    }
    const detail = e instanceof Error ? e.message : String(e);
    console.error(JSON.stringify({ event: 'ask.failed', qid, error: detail.slice(0, 200) }));

    // A rate limit is not a malformed question — saying so keeps the failure honest
    // and tells the user the app is fine and the model is busy.
    const rateLimited = /429|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(detail);

    return NextResponse.json(
      {
        outcome: rateLimited ? 'unavailable' : 'error',
        message: rateLimited
          ? 'The model is rate-limited right now. Every figure elsewhere in the app is computed locally and is unaffected — this input box is the only thing that degrades.'
          : "I couldn't turn that into a query I can run. Try asking about a category, a merchant or a month.",
      },
      { status: 200 }, // a failed question is a normal outcome, not a server fault
    );
  }
}
