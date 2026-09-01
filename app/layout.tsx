import type { Metadata } from 'next';
import { Instrument_Serif, Inter, JetBrains_Mono } from 'next/font/google';
import Link from 'next/link';
import './globals.css';

/**
 * Instrument Serif for display — sharp and editorial, and unlike the geometric sans
 * every finance app defaults to. Inter for body, JetBrains Mono for tabular figures.
 */
const display = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-display-loaded',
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
    <html lang="en-IN" className={`${display.variable} ${inter.variable} ${mono.variable}`}>
      <head>
        <style>{`
          :root {
            --font-display: var(--font-display-loaded), ui-serif, Georgia, serif;
            --font-sans: var(--font-sans-loaded), ui-sans-serif, system-ui, sans-serif;
            --font-mono: var(--font-mono-loaded), ui-monospace, Menlo, monospace;
          }
        `}</style>
      </head>
      <body className="min-h-screen">
        <header className="sticky top-0 z-20 border-b border-line bg-[color:var(--ground)]/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1140px] items-center justify-between gap-8 px-6 py-3.5">
            <Link href="/" className="flex items-center gap-2.5">
              <span
                aria-hidden
                className="h-2 w-2 rounded-full bg-accent"
                style={{ boxShadow: '0 0 12px var(--accent-glow)' }}
              />
              <span className="display text-[21px] leading-none">Ledger</span>
            </Link>

            <nav className="flex items-center gap-1 text-[13.5px]">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="rounded-lg px-3 py-1.5 text-ink-2 transition-colors hover:bg-raised hover:text-ink"
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-[1140px] px-6 py-12">{children}</main>

        <footer className="mx-auto max-w-[1140px] px-6 pb-16">
          <p className="max-w-[70ch] border-t border-line pt-6 text-[12.5px] leading-relaxed text-ink-3">
            These are observations from your own transaction data, not financial advice.
            Every figure is computed locally from a single synthetic dataset of 338 transactions.
          </p>
        </footer>
      </body>
    </html>
  );
}
