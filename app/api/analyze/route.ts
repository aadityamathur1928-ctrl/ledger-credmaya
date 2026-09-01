import { NextResponse } from 'next/server';
import { buildModel } from '@/lib/finance/model';

/**
 * Run the pipeline on a user-supplied CSV.
 *
 * The file is parsed, computed and discarded within the request — never written to disk,
 * never logged, never persisted. There is no database, so "session-only" is enforced by
 * the architecture rather than by a retention policy.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 2_000_000;

export async function POST(request: Request) {
  const csv = await request.text();

  if (!csv.trim()) {
    return NextResponse.json({ ok: false, message: 'That file is empty.' }, { status: 400 });
  }
  if (csv.length > MAX_BYTES) {
    return NextResponse.json({ ok: false, message: 'That file is larger than 2 MB.' }, { status: 413 });
  }

  try {
    const model = buildModel(csv);

    if (model.transactions.length === 0) {
      return NextResponse.json({
        ok: false,
        message: `No valid rows. ${model.errors.length} row(s) failed validation — the file needs the columns: transaction_id, date, account, transaction_type, merchant, description, amount_inr, direction, category_hint.`,
      });
    }

    const complete = model.monthly.filter((m) => !m.isPartial);

    return NextResponse.json({
      ok: true,
      summary: {
        transactions: model.transactions.length,
        // Row-level errors degrade one transaction, not the file.
        skippedRows: model.errors.length,
        months: complete.length,
        income: model.totals.income,
        expenditure: model.totals.expenditure,
        surplus: model.totals.surplus,
        savingsRate: model.totals.savingsRate,
        duplicates: model.duplicates.count,
        duplicateTotal: model.duplicates.total,
        recurringStreams: model.recurring.length,
        topInsight: model.insights[0]
          ? { headline: model.insights[0].headline, figure: model.insights[0].figure }
          : null,
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, message: 'Could not read that file as a transaction CSV.' },
      { status: 200 },
    );
  }
}
