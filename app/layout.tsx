import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import Link from 'next/link';
import { Menu, SideNav } from '@/components/nav';
import { Hills, Mark, Waves } from '@/components/icons';
import { Fig } from '@/components/ui';
import { SITE_DISCLAIMER } from '@/lib/registry';
import './globals.css';
const sans = localFont({ src: './fonts/figtree.woff2', weight: '300 900', variable: '--f-sans', display: 'swap' });
const serif = localFont({ src: './fonts/source-serif.woff2', weight: '200 900', variable: '--f-serif', display: 'swap' });
const mono = localFont({ src: './fonts/spline-mono.woff2', weight: '300 700', variable: '--f-mono', display: 'swap', preload: false });
const url = process.env.SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000');
export const metadata: Metadata = { metadataBase: new URL(url), title: { default: 'Osero Lens', template: '%s | Osero Lens' }, description: 'Independent, read-only analytics for Osero: capital, Foundry funds, Drops estimates and rules, each number with its source.', openGraph: { siteName: 'Osero Lens', type: 'website' } };
export const viewport: Viewport = { themeColor: '#fdfaf6', width: 'device-width', initialScale: 1 };
const Brand = () => <Link href="/" className="brand"><Mark />Osero Lens</Link>;
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}><body>
      <a className="skip" href="#main">Skip to content</a>
      <div className="app">
        <header className="side"><Brand /><p className="tagline">On-chain analytics for Osero and the Sky ecosystem</p><SideNav />
          <div className="about"><Hills /><div><strong>Track. Verify. Understand.</strong>{SITE_DISCLAIMER}</div></div></header>
        <header className="top"><div className="wrap"><Brand /><Menu /></div></header>
        <div style={{ minWidth: 0 }}>
          <div className="indep"><div className="wrap">{SITE_DISCLAIMER}</div></div>
          <main id="main"><Waves /><div className="wrap">{children}</div></main>
          <footer className="foot"><div className="wrap">
            <div><p>{SITE_DISCLAIMER} Osero Lens only reads public data. It never asks you to connect a wallet, sign or pay.</p><p style={{ marginTop: 8 }}>Nothing here is financial advice. Drops have no monetary value under Osero&rsquo;s own terms.</p></div>
            <ul className="key" aria-label="How to read the numbers"><li><Fig>Solid line</Fig> read directly from the chain</li><li><Fig kind="reported">Dashed line</Fig> stated by someone else, not verified here</li><li><Fig kind="estimated">Dotted line</Fig> estimated by Osero Lens</li></ul>
          </div></footer>
        </div>
      </div>
    </body></html>
  );
}
