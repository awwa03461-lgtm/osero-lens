import Link from 'next/link';
export default function NotFound() { return <><h1>There is no page here</h1><p className="lead">Go to the <Link href="/">overview</Link> or <Link href="/check">check a wallet</Link>.</p></>; }
