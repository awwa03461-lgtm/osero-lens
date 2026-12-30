'use client';
export default function Error({ reset }: { reset: () => void }) { return <><h1>This page could not be built</h1><p className="lead">One of its sources failed. No numbers are shown rather than old or partial ones.</p><p style={{ marginTop: 24 }}><button className="btn" onClick={reset}>Load again</button></p></>; }
