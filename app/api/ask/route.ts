import { NextResponse } from 'next/server';
import { getFinancialModel } from '@/lib/finance/model';
import { executeQuery, planVocabulary } from '@/lib/finance/query';
import { isUnsupported, QueryPlanSchema } from '@/lib/ai/schema';
import { planSystemPrompt, planUserPrompt, narrateUserPrompt, NARRATE_SYSTEM } from '@/lib/ai/prompt';
import { requestPlan, narrate, isLlmConfigured, LlmUnavailableError } from '@/lib/ai/client';
import { createHash } from 'node:crypto';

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

/**
 * Per-IP rate limit. In-memory is correct for a single deployable with no database;
 * at scale this moves to Redis or the edge. Documented in the README as a known limit.
 */
const RATE_LIMIT = { windowMs: 60_000, max: 10 };
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT.windowMs);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_LIMIT.max;
}

/** Log a hash, never content. A financial question is itself sensitive. */
function fingerprint(s: string): string {
  return createHash('sha256').update(s).digest('hex').slice(0, 12);
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';

  if (rateLimited(ip)) {
    return NextResponse.json(
      { outcome: 'error', message: 'Too many questions in a row. Try again in a minute.' },
      { status: 429 },
    );
  }

  let question: string;
  try {
    const body = await request.json();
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
          'Ask is not configured on this deployment (no API key). Every figure elsewhere in the app is computed locally and unaffected.',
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
    try {
      answer = await narrate(NARRATE_SYSTEM, narrateUserPrompt(question, plan, result));
    } catch {
      // Narration is best-effort: the computed figures still render without it.
      console.warn(JSON.stringify({ event: 'ask.narrate_failed', qid }));
    }

    console.info(
      JSON.stringify({ event: 'ask.ok', qid, attempts, intent: plan.intent, metric: plan.metric, matched: result.matchedCount }),
    );

    return NextResponse.json({
      outcome: 'ok',
      answer,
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
    console.error(JSON.stringify({ event: 'ask.failed', qid, error: String(e).slice(0, 200) }));
    return NextResponse.json(
      {
        outcome: 'error',
        message:
          "I couldn't turn that into a query I can run. Try asking about a category, a merchant or a month.",
      },
      { status: 200 }, // a failed question is a normal outcome, not a server fault
    );
  }
}
