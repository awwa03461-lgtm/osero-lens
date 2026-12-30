import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import Link from 'next/link';
import { Nav } from '@/components/nav';
import { Fig } from '@/components/ui';
import { SITE_DISCLAIMER } from '@/lib/registry';
import './globals.css';
const sans = localFont({ src: './fonts/schibsted.woff2', weight: '400 900', variable: '--sans', display: 'swap' });
const mono = localFont({ src: './fonts/spline-mono.woff2', weight: '300 700', variable: '--mono', display: 'swap', preload: false });
const url = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000');
export const metadata: Metadata = { metadataBase: new URL(url), title: { default: 'Osero Lens', template: '%s | Osero Lens' }, description: 'Independent, read-only analytics for Osero: capital, Foundry funds, Drops estimates and rules, each number with its source.', openGraph: { siteName: 'Osero Lens', type: 'website' } };
export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}><body>
      <a className="skip" href="#main">Skip to content</a>
      <header className="head" style={{ position: 'relative' }}><div className="wrap"><Link href="/" className="brand"><svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="12" r="8.5" fill="none" stroke="#141813" strokeWidth="3.4" /><path d="M4 28h24" stroke="#5a8a3c" strokeWidth="3.4" /></svg>Osero Lens</Link><Nav /></div></header>
      <div className="indep"><div className="wrap">{SITE_DISCLAIMER}</div></div>
      <main id="main"><div className="wrap">{children}</div></main>
      <footer className="foot"><div className="wrap">
        <div><p>{SITE_DISCLAIMER} Osero Lens only reads public data. It never asks you to connect a wallet, sign or pay.</p><p style={{ marginTop: 10 }}>Nothing here is financial advice. Drops have no monetary value under Osero&rsquo;s own terms.</p></div>
        <ul className="key" aria-label="How to read the numbers"><li><Fig>Solid line</Fig> read directly from the chain</li><li><Fig kind="reported">Dashed line</Fig> stated by someone else, not verified here</li><li><Fig kind="estimated">Dotted line</Fig> estimated by Osero Lens</li></ul>
      </div></footer>
    </body></html>
  );
}
