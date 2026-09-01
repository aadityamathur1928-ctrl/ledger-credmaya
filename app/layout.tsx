import type { Metadata } from 'next';
import { Fraunces, Inter, JetBrains_Mono } from 'next/font/google';
import Link from 'next/link';
import './globals.css';

/**
 * Three type roles: Fraunces for display (optical sizing earns its place at headline
 * sizes), Inter for body, JetBrains Mono for every figure.
 */
const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-display-loaded',
  axes: ['SOFT', 'WONK'],
  display: 'swap',
});
const inter = Inter({ subsets: ['latin'], variable: '--font-sans-loaded', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono-loaded', display: 'swap' });

export const metadata: Metadata = {
  title: 'Ledger',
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
    <html lang="en-IN" className={`${fraunces.variable} ${inter.variable} ${mono.variable}`}>
      <head>
        <style>{`
          :root {
            --font-display: var(--font-display-loaded), ui-serif, Georgia, serif;
            --font-sans: var(--font-sans-loaded), ui-sans-serif, system-ui, sans-serif;
            --font-mono: var(--font-mono-loaded), ui-monospace, Menlo, monospace;
          }
        `}</style>
      </head>
      <body className="min-h-screen antialiased">
        <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-8 px-6 py-3">
            <Link href="/" className="group flex items-baseline gap-2">
              <span className="display text-[19px] font-semibold text-ink">Ledger</span>
              <span className="hidden text-[12.5px] text-ink-3 sm:inline">
                where your money actually goes
              </span>
            </Link>
            <nav className="flex items-center gap-0.5 text-[13.5px] font-medium">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="rounded-lg px-3 py-1.5 text-ink-2 transition-colors hover:bg-surface-sunk hover:text-ink"
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-[1120px] px-6 py-10">{children}</main>

        <footer className="mx-auto max-w-[1120px] px-6 pb-14">
          <p className="max-w-[68ch] border-t border-line pt-5 text-[12.5px] leading-relaxed text-ink-3">
            These are observations from your own transaction data, not financial advice.
            Every figure is computed locally from a single synthetic dataset of 338 transactions.
          </p>
        </footer>
      </body>
    </html>
  );
}
