import { FOUNDRY as F, NETWORKS, type Network } from './registry';
import { TOPIC, addressOf, pad, word } from './sources/events';
import type { LogFilter, RawLog } from './sources/hypersync';
import { DAY, fromDay, toDay } from './drops/engine';

export type Destination = 'base-vault' | 'ethereum-vault' | 'test-facility' | 'test-proxy' | 'sparklend';
export interface Move { ts: number; network: 'ethereum' | 'base'; asset: 'USDS' | 'USDC'; usd: number; out: boolean; party: string; label: string; to: Destination | null; tx: string }
export interface Movements { asOf: number; moves: Move[]; days: ({ day: string } & Record<Destination, number>)[] }

const LABELS: Record<string, [string, Destination | null]> = {
  [F.vaultBase.toLowerCase()]: ['USDC Prime vault, Base', 'base-vault'], [F.vaultEthereum.toLowerCase()]: ['USDC Prime vault, Ethereum', 'ethereum-vault'],
  [F.testFacility.toLowerCase()]: ['Test NFAT Facility', 'test-facility'], [F.testFacilityProxy.toLowerCase()]: ['Test facility proxy', 'test-proxy'],
  '0xc02ab1a5eaa8d1b114ef786d9bde108cd4364359': ['SparkLend USDS', 'sparklend'],
  '0xd0bb61b34771146e31055f20f329cdf97429f889': ['Sky credit line (allocator buffer)', null],
  '0x3225737a9bbb6473cb4a45b7244aca2befdb276a': ['Sky DAI to USDS converter', null],
  '0x37305b1cd40574e4c5ce33f8e8306be057fd7341': ['Sky PSM (swap to or from USDC)', null],
  '0xfd78ee919681417d192449715b2594ab58f5d002': ['Circle CCTP bridge', null],
};
export const movementFilters = (id: 'ethereum' | 'base'): LogFilter[] => {
  const proxy = [pad(id === 'ethereum' ? F.proxyEthereum : F.proxyBase)];
  const address = id === 'ethereum' ? [F.usds.toLowerCase(), F.usdcEthereum.toLowerCase()] : [F.usdcBase.toLowerCase()];
  return [{ address, topics: [[TOPIC.transfer], proxy, [], []] }, { address, topics: [[TOPIC.transfer], [], proxy, []] }];
};
/** Every USDS and USDC transfer of the two ALM Proxies. Other destinations stay labelled as unknown. */
export function buildMovements(logs: { network: Network; logs: RawLog[] }[], asOf: number): Movements {
  const moves: Move[] = [];
  for (const { network: n, logs: list } of logs) {
    const id = n.id as 'ethereum' | 'base', proxy = (id === 'ethereum' ? F.proxyEthereum : F.proxyBase).toLowerCase();
    for (const l of list) {
      const from = addressOf(l.topics[1]!), to = addressOf(l.topics[2]!), usds = l.address === F.usds.toLowerCase(), out = from === proxy, party = out ? to : from;
      const usd = Number(word(l.data, 0)) / (usds ? 1e18 : 1e6);
      if (from === to || usd < 1) continue;
      const known = LABELS[party] ?? (/^0x0+$/.test(party) ? [id === 'base' ? 'Circle CCTP bridge' : 'Mint or burn', null] as [string, null] : undefined);
      moves.push({ ts: l.ts, network: id, asset: usds ? 'USDS' : 'USDC', usd, out, party, label: known?.[0] ?? 'Other address', to: known?.[1] ?? null, tx: l.tx });
    }
  }
  moves.sort((a, b) => a.ts - b.ts);
  const run: Record<Destination, number> = { 'base-vault': 0, 'ethereum-vault': 0, 'test-facility': 0, 'test-proxy': 0, sparklend: 0 }, days: Movements['days'] = [];
  for (const m of moves) {
    if (!m.to) continue;
    run[m.to] += m.out ? m.usd : -m.usd;
    const day = toDay(m.ts), last = days[days.length - 1];
    if (last?.day === day) Object.assign(last, run); else days.push({ day, ...run });
  }
  const daily: Movements['days'] = [];
  for (let i = 0, t = days.length ? fromDay(days[0]!.day) : asOf; days.length && t <= asOf; t += DAY) {
    const day = toDay(t); while (i + 1 < days.length && days[i + 1]!.day <= day) i++;
    daily.push({ ...days[i]!, day });
  }
  return { asOf, moves: moves.reverse(), days: daily };
}
export const MOVEMENT_NETWORKS = [NETWORKS.ethereum, NETWORKS.base];
