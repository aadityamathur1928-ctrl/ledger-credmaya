import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ledger — where your money actually goes',
  description:
    'A short, opinionated financial briefing: the two things worth changing, and the numbers behind them.',
};

const NAV = [
  { href: '/', label: 'Overview' },
  { href: '/spending', label: 'Spending' },
  { href: '/commitments', label: 'Commitments' },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-screen">
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-6 px-5 py-3.5">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid h-6 w-6 place-items-center rounded bg-accent text-[13px] font-semibold text-white">
                L
              </span>
              <span className="text-[15px] font-semibold tracking-tight">Ledger</span>
            </Link>
            <nav className="flex items-center gap-1 text-[13.5px]">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="rounded-md px-2.5 py-1.5 text-ink-muted transition-colors hover:bg-ground hover:text-ink"
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-5 py-8">{children}</main>

        <footer className="mx-auto max-w-5xl px-5 pb-12 pt-4">
          <p className="border-t border-line pt-4 text-[12.5px] leading-relaxed text-ink-faint">
            These are observations from your own transaction data, not financial advice.
            Figures are computed locally from a single synthetic dataset of 338 transactions.
          </p>
        </footer>
      </body>
    </html>
  );
}
