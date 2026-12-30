'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
const PAGES = [['/', 'Overview'], ['/check', 'Tag Check'], ['/drops', 'Drops Lab'], ['/foundry', 'Money Trail'], ['/capital', 'Capital'], ['/rules', 'Rulebook'], ['/drift', 'Drift Watch'], ['/method', 'Method']] as const;
export function Nav() {
  const path = usePathname(), menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (menu.current) menu.current.open = false; }, [path]);
  const items = PAGES.map(([href, label]) => <li key={href}><Link href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link></li>);
  return <><nav aria-label="Pages" style={{ marginLeft: 'auto' }} className="navbox"><ul className="nav">{items}</ul></nav><details className="menu" ref={menu}><summary>Menu</summary><ul>{items}</ul></details></>;
}
