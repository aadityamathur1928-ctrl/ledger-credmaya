import type { Metadata } from 'next';
import { Archivo, Inter, JetBrains_Mono } from 'next/font/google';
import Link from 'next/link';
import './globals.css';

/**
 * Archivo carries a real width axis, so headlines can be set heavy AND condensed —
 * the compressed uppercase look the design depends on, without faux-narrow scaling.
 */
const display = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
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
            --font-display: var(--font-display-loaded), "Arial Narrow", system-ui, sans-serif;
            --font-sans: var(--font-sans-loaded), ui-sans-serif, system-ui, sans-serif;
            --font-mono: var(--font-mono-loaded), ui-monospace, Menlo, monospace;
          }
        `}</style>
      </head>
      <body className="min-h-screen">
        <header className="sticky top-0 z-20 border-b border-line bg-ground/90 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-8 px-6 py-4">
            <Link href="/" className="display text-[24px] italic tracking-tight">
              Ledger
            </Link>

            <nav className="flex items-center gap-1 text-[13px] font-semibold uppercase tracking-wider">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className="rounded-lg px-3 py-2 text-ink-2 transition-colors hover:bg-raised hover:text-ink"
                >
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>

        <main className="mx-auto max-w-[1180px] px-6 py-12">{children}</main>

        <footer className="mx-auto max-w-[1180px] px-6 pb-16">
          <p className="max-w-[70ch] border-t border-line pt-6 text-[12.5px] leading-relaxed text-ink-3">
            These are observations from your own transaction data, not financial advice.
            Every figure is computed locally from a single synthetic dataset of 338 transactions.
          </p>
        </footer>
      </body>
    </html>
  );
}
