'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Icon, type IconName } from './icons';
const PAGES: [string, string, IconName][] = [['/', 'Overview', 'home'], ['/check', 'Tag Check', 'wallet'], ['/drops', 'Drops Lab', 'bars'], ['/foundry', 'Money Trail', 'layers'], ['/capital', 'Capital', 'pie'], ['/rules', 'Rulebook', 'book'], ['/drift', 'Drift Watch', 'wave'], ['/method', 'Method', 'info']];
const Items = () => { const path = usePathname(); return <ul className="nav">{PAGES.map(([href, label, icon]) => <li key={href}><Link href={href} aria-current={path === href ? 'page' : undefined}><Icon n={icon} />{label}</Link></li>)}</ul>; };
export const SideNav = () => <nav aria-label="Pages"><Items /></nav>;
export function Menu() {
  const path = usePathname(), menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (menu.current) menu.current.open = false; }, [path]);
  return <details className="menu" ref={menu}><summary><Icon n="menu" />Menu</summary><nav aria-label="Pages"><Items /></nav></details>;
}
