import { describe, expect, it } from 'vitest';
import ssr from './fixtures/ssr.json';
import morpho from './fixtures/morpho.json';
import referral from './fixtures/referral-log.json';
import { SusdsRate, strategyLeverage, type SsrChange } from '../src/lib/valuation';
import { TOPIC, decodeTag, pad } from '../src/lib/sources/events';
import { NETWORKS, OSERO_CODE, YIELD_STRATEGY } from '../src/lib/registry';
import { buildCapital, type WalletLedger } from '../src/lib/capital';
import { compareDrift, extractFacts, pageText } from '../src/lib/drift';
import { fromDay } from '../src/lib/drops/engine';
import { E18, ZERO, addr } from './chain';

const changes = ssr.events.map((e): SsrChange => [e[0] as number, `0x${e[1]}`]);
describe('real on-chain values', () => {
  it('rebuilds the sUSDS rate stored by the contract', () => {
    const rate = new SusdsRate(changes), onchain = Number(BigInt(`0x${ssr.drip.chi}`)) / 1e27;
    expect(Math.abs(rate.at(ssr.drip.timestamp) / onchain - 1)).toBeLessThan(1e-13);
    expect(rate.apy()).toBeCloseTo(0.038, 6);
  });
  it('decodes a real Osero deposit', () => {
    const t = decodeTag(NETWORKS.ethereum, referral.log)!;
    expect(t.code).toBe(OSERO_CODE); expect(t.wallet).toBe('0x896d7bd6d6892e3f584e52ca8b25a54a90e3b2b9');
    expect((Number(t.shares) / 1e18) * new SusdsRate(changes).at(t.ts)).toBeCloseTo(t.assetsUsd, 9);
  });
  it('decodes a real Base swap into sUSDS', () => {
    // base.blockscout.com, tx 0x3957f04ae11988e7d579d757996c73affb70ca52ec9b3fb561baa8c6c93f233e, read 30 December 2026
    const t = decodeTag(NETWORKS.base, { block: 0x3197c7a, ts: 0x6abd55d7, logIndex: 0x204, tx: '', address: NETWORKS.base.psm!.toLowerCase(), topics: [TOPIC.psmSwap, pad(NETWORKS.base.usdc), pad(NETWORKS.base.susds), pad('0x3128a0f7f0ea68e7b7c9b00afa7e41045828e858')],
      data: '0x0000000000000000000000003128a0f7f0ea68e7b7c9b00afa7e41045828e858000000000000000000000000000000000000000000000000000000003d821b9f000000000000000000000000000000000000000000000032572dd5f79142c0000000000000000000000000000000000000000000000000000000000000000000' })!;
    expect(t).toMatchObject({ code: 0, wallet: '0x3128a0f7f0ea68e7b7c9b00afa7e41045828e858', assetsUsd: 1031.936927 });
    expect((Number(t.shares) / 1e18) * new SusdsRate(changes).at(t.ts)).toBeCloseTo(t.assetsUsd, 2);
  });
  it('measures the first Yield+ position at about 4.97x', () => {
    const id = pad('0x1'), who = pad(YIELD_STRATEGY);
    const logs = morpho.logs.map((l) => ({ ...l, tx: '', address: '', topics: [l.t === 'supply' ? TOPIC.morphoSupplyCollateral : TOPIC.morphoBorrow, id, who, who] }));
    const x = Object.values(strategyLeverage(logs, new SusdsRate(changes), morpho.logs[0]!.ts + 7200))[0]!;
    // 69,422.7 sUSDS at 1.1059 against 61,554.4 of debt
    const exposure = (Number(0x02f01ebc5bf9a8e00000n + 0x0bc28edf81108a800000n) / 1e18) * new SusdsRate(changes).at(morpho.logs[0]!.ts), debt = 0x0e54fd3f31 / 1e6;
    expect(x).toBeCloseTo(exposure / (exposure - debt), 3); expect(x).toBeGreaterThan(3); expect(x).toBeLessThan(8);
  });
});

describe('capital rules', () => {
  const flat = new SusdsRate([[1, `0x${(10n ** 27n).toString(16)}`]]), A = addr(1), t0 = fromDay('2026-07-01');
  let b = 0;
  const led = (network: 'ethereum' | 'base', steps: [day: number, kind: string, usd: number, code?: number][]): WalletLedger => {
    const l: WalletLedger = { wallet: A, network, isContract: false, transfers: [], tags: [] };
    for (const [d, kind, usd, code] of steps) {
      const ts = t0 + d * 86400 + 60, tx = `x${++b}`, shares = BigInt(usd) * E18, inn = kind !== 'redeem' && kind !== 'send';
      if (kind !== 'retag') l.transfers.push({ block: b, logIndex: 1, ts, tx, from: inn ? (kind === 'deposit' ? ZERO : addr(7)) : A, to: inn ? A : kind === 'redeem' ? ZERO : addr(7), shares });
      if (kind === 'deposit') l.tags.push({ block: b, logIndex: 2, ts, tx, code: code!, assetsUsd: usd, shares });
    }
    return l;
  };
  const run = (l: WalletLedger[], days = 60) => buildCapital(l, [], flat, '2026-07-01', t0 + days * 86400);
  it('never attributes sUSDS that arrived by transfer', () => { const r = run([led('ethereum', [[0, 'receive', 900], [1, 'deposit', 100, 3000]])]); expect(r.totals.attributed).toBe(100); expect(r.totals.tagged).toBe(1000); });
  it('takes the newest sUSDS first', () => { const r = run([led('ethereum', [[0, 'deposit', 1000, 3000], [1, 'receive', 300], [2, 'redeem', 400]])]); expect(r.totals.attributed).toBe(900); });
  it('drops to zero while the wallet uses another code and returns after', () => {
    const steps: any[] = [[0, 'deposit', 1000, 3000], [5, 'deposit', 50, 3500]];
    expect(run([led('ethereum', steps)]).totals).toMatchObject({ attributed: 0, retaggedAway: 1, walletsActive: 0 });
    const back = run([led('ethereum', [...steps, [9, 'deposit', 10, 3000]])]); expect(back.totals.attributed).toBe(1010);
    expect(back.days.reduce((a, d) => a + d.retaggedOut - d.retaggedIn, 0)).toBe(0);
  });
  it('does not count a bridge as new money', () => {
    const r = run([led('ethereum', [[0, 'deposit', 1000, 3000], [3, 'send', 1000]]), led('base', [[3, 'receive', 1000]])]);
    expect(r.totals).toMatchObject({ attributed: 0, cumulativeDeposits: 1000, walletsEver: 1, walletsActive: 0 });
  });
  it('separates a move from new money', () => { const r = run([led('ethereum', [[0, 'deposit', 1000, 3000], [3, 'redeem', 1000]]), led('base', [[4, 'deposit', 1200, 3000]])]); expect(r.totals).toMatchObject({ attributed: 1200, cumulativeDeposits: 2200, movedDeposits: 1000, netNewDeposits: 1200, walletsEver: 1 }); });
  it('balances every flow', () => {
    const r = run([led('ethereum', [[0, 'deposit', 1000, 3000], [2, 'receive', 70], [3, 'redeem', 120], [6, 'deposit', 500, 3000], [9, 'send', 640], [12, 'deposit', 5, 3600], [15, 'deposit', 7, 3000]])]);
    const s = r.days.reduce((a, d) => a + d.deposits + d.retaggedIn - d.withdrawn - d.sent - d.retaggedOut, 0); expect(s).toBeCloseTo(r.totals.attributed, 6);
  });
  it('measures who stayed', () => { const r = run([led('ethereum', [[0, 'deposit', 1000, 3000], [40, 'redeem', 950]])], 70); expect(r.cohorts[0]).toMatchObject({ month: '2026-07', wallets: 1, kept: { 30: { eligible: 1, stayed: 1 }, 60: { eligible: 1, stayed: 0 }, 90: null } }); });
  it('hides groups smaller than five', () => { const r = run([led('ethereum', [[0, 'deposit', 1000, 3000]])]); expect(r.sizes.find((s) => s.label === '$1K to $10K')).toMatchObject({ wallets: null, capital: null }); });
});

describe('drift', () => {
  const chain: any = { maxLine: 5e8, gap: 1.5e8, places: [{ id: 'base-vault', usd: 4e7 }, { id: 'test-facility', usd: 5e6 }] };
  it('reads the documented limits', () => expect(extractFacts('contracts', pageText('<p>Debt ceiling: up to 100,000,000 USDS through it, raised in steps of 15,000,000 USDS at most</p>'), 'h')).toMatchObject({ ceiling: 1e8, step: 1.5e7 }));
  it('reports five differences today', () => expect(compareDrift({}, chain).map((r) => r.status)).toEqual(['differs', 'differs', 'differs', 'differs', 'differs']));
  it('reads the spell table', () => expect(extractFacts('spells', '| November 19, 2026 | Base instance initialized | Pending execution | [PR #8](x) | | October 8, 2026 | PSM | Executed |', 'h')).toMatchObject({ novemberPending: true, hasDecemberSpell: false }));
  it('says nothing without chain data', () => expect(compareDrift({}, null).every((r) => r.status === 'unknown')).toBe(true));
  it('turns to agrees once the docs change', () => expect(compareDrift({ contracts: { textHash: '', ceiling: 5e8, step: 1.5e8, readAt: 'x' } }, chain).slice(0, 2).map((r) => r.status)).toEqual(['agrees', 'agrees']));
});
