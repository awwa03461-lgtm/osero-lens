import { NETWORKS, YIELD_STRATEGY, MORPHO, VAULT_PLACES, OSERO_CODE, CODE_RANGE, type Network } from '../registry';
import type { LogFilter, RawLog } from './hypersync';

export const TOPIC = {
  referral: '0xb30a03a0e2a407f18ae0e83491331dc069d1521e292feffb071e61c8f7f40636',
  psmSwap: '0xdba43ee9916cb156cc32a5d3406e87341e568126a46815294073ba25c9400246',
  transfer: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
  file: '0xe986e40cc8c151830d4f61050f4fb2e4add8567caad2d5f5496f9158e91fe4c7',
  vaultDeposit: '0xdcbc1c05240f31ff3ad067ef1ee35ce4997762752e3a095284754544f4c709d7',
  vaultWithdraw: '0xfbde797d201c681b91056529119e0b02407c7bb96a4a2c75c01fc9667232c8db',
  morphoSupplyCollateral: '0xa3b9472a1399e17e123f3c2e6586c23e504184d504de59cdaa2b375e880c6184',
  morphoWithdrawCollateral: '0xe80ebd7cc9223d7382aab2e0d1d6155c65651f83d53c8b9b06901d167e321142',
  morphoBorrow: '0x570954540bed6b1304a87dfe815a5eda4a648f7097a16240dcd85c9b5fd42a43',
  morphoRepay: '0x52acb05cebbd3cd39715469f22afbf5a17496295ef3bc9bb5944056c63ccaa09',
} as const;

export const pad = (hex: string) => `0x${hex.toLowerCase().replace(/^0x/, '').padStart(64, '0')}`;
export const addressOf = (word: string) => `0x${word.slice(-40).toLowerCase()}`;
export const word = (data: string, i: number): bigint => {
  const w = data.slice(2 + i * 64, 2 + (i + 1) * 64);
  if (w.length !== 64) throw new Error(`Event data is too short: expected word ${i}`);
  return BigInt(`0x${w}`);
};

export interface TagEvent { block: number; ts: number; logIndex: number; tx: string; code: number; wallet: string; assetsUsd: number; shares: bigint }
export interface ShareTransfer { block: number; ts: number; logIndex: number; tx: string; from: string; to: string; shares: bigint }

/** A deposit that names a referral code: `Referral` on Ethereum, a PSM swap into sUSDS elsewhere. */
export function decodeTag(n: Network, l: RawLog): TagEvent | null {
  if (n.id === 'ethereum') {
    if (l.topics[0] !== TOPIC.referral || l.address !== n.susds.toLowerCase()) return null;
    return { block: l.block, ts: l.ts, logIndex: l.logIndex, tx: l.tx, code: Number(BigInt(l.topics[1]!)), wallet: addressOf(l.topics[2]!), assetsUsd: Number(word(l.data, 0)) / 1e18, shares: word(l.data, 1) };
  }
  if (l.topics[0] !== TOPIC.psmSwap || addressOf(l.topics[2]!) !== n.susds.toLowerCase()) return null;
  // data: sender, amountIn, amountOut, referralCode. USDC has 6 decimals, USDS has 18.
  const amountIn = word(l.data, 1), code = word(l.data, 3);
  const usdc = n.usdc.toLowerCase() === addressOf(l.topics[1]!);
  return { block: l.block, ts: l.ts, logIndex: l.logIndex, tx: l.tx, code: code > 0xffffffffn ? -1 : Number(code), wallet: addressOf(l.topics[3]!), assetsUsd: Number(amountIn) / (usdc ? 1e6 : 1e18), shares: word(l.data, 2) };
}
export function decodeTransfer(l: RawLog): ShareTransfer | null {
  if (l.topics[0] !== TOPIC.transfer || l.topics.length < 3) return null;
  return { block: l.block, ts: l.ts, logIndex: l.logIndex, tx: l.tx, from: addressOf(l.topics[1]!), to: addressOf(l.topics[2]!), shares: word(l.data, 0) };
}

/** Every deposit with any code, so that a later change to another code is seen. */
export function tagFilters(n: Network): LogFilter[] {
  return n.id === 'ethereum'
    ? [{ address: [n.susds.toLowerCase()], topics: [[TOPIC.referral], [], [], []] }]
    : [{ address: [n.psm!.toLowerCase()], topics: [[TOPIC.psmSwap], [], [pad(n.susds)], []] }];
}
export function transferFilters(token: string, wallets: string[]): LogFilter[] {
  const w = wallets.map(pad), address = [token.toLowerCase()];
  return [
    { address, topics: [[TOPIC.transfer], w, [], []] },
    { address, topics: [[TOPIC.transfer], [], w, []] },
  ];
}
/** Everything Tag Check needs for one wallet on one network. */
export function walletFilters(n: Network, wallet: string): LogFilter[] {
  const w = [pad(wallet)];
  const f = transferFilters(n.susds, [wallet]);
  if (n.id === 'ethereum') {
    f.push({ address: [n.susds.toLowerCase()], topics: [[TOPIC.referral], [], w, []] });
    for (const v of VAULT_PLACES) f.push(...transferFilters(v.token, [wallet]));
  } else f.push({ address: [n.psm!.toLowerCase()], topics: [[TOPIC.psmSwap], [], [pad(n.susds)], w] });
  return f;
}
/** Shared Ethereum history: savings rate changes, vault prices and the Yield+ strategy position. */
export function marketFilters(): LogFilter[] {
  const vaults = VAULT_PLACES.filter((v) => v.pricing !== 'yield-plus').map((v) => v.token.toLowerCase());
  return [
    { address: [NETWORKS.ethereum.susds.toLowerCase()], topics: [[TOPIC.file], [], [], []] },
    { address: vaults, topics: [[TOPIC.vaultDeposit, TOPIC.vaultWithdraw], [], [], []] },
    { address: [MORPHO.toLowerCase()], topics: [[TOPIC.morphoSupplyCollateral, TOPIC.morphoWithdrawCollateral, TOPIC.morphoBorrow, TOPIC.morphoRepay], [], [], [pad(YIELD_STRATEGY)]] },
  ];
}
export const isFamily = (code: number) => code >= CODE_RANGE.from && code <= CODE_RANGE.to;
export const isOsero = (code: number) => code === OSERO_CODE;
