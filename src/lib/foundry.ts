import { FOUNDRY as F, NETWORKS } from './registry';
import { Rpc, call, uint } from './sources/rpc';

export interface FoundryState {
  asOf: number; block: number; baseBlock: number;
  debt: number; line: number; maxLine: number; gap: number; ttlHours: number;
  places: { id: 'base-vault' | 'ethereum-vault' | 'test-facility' | 'test-proxy' | 'idle'; label: string; network: 'Ethereum' | 'Base'; usd: number; shares?: number; address: string; note: string }[];
  total: number; difference: number;
}
const wad = (v: bigint) => Number(v) / 1e18, usdc = (v: bigint) => Number(v) / 1e6, rad = (v: bigint) => Number(v / 10n ** 27n) / 1e18;

/** Everything is read at one block per network. Vault shares are converted to assets by the vault itself. */
export async function readFoundry(rpc = new Rpc()): Promise<FoundryState> {
  const eth = NETWORKS.ethereum, base = NETWORKS.base;
  const [h1, h2] = await Promise.all([rpc.blockNumber(eth), rpc.blockNumber(base)]);
  const block = h1 - 3, baseBlock = h2 - 10;
  const [e, b, asOf] = await Promise.all([
    rpc.calls(eth, [
      { to: F.vat, data: call.ilks(F.ilk) }, { to: F.autoLine, data: call.ilks(F.ilk) },
      { to: F.usds, data: call.balanceOf(F.proxyEthereum) }, { to: F.usdcEthereum, data: call.balanceOf(F.proxyEthereum) },
      { to: F.vaultEthereum, data: call.balanceOf(F.proxyEthereum) },
      { to: F.usds, data: call.balanceOf(F.testFacility) }, { to: F.usds, data: call.balanceOf(F.testFacilityProxy) },
    ], block),
    rpc.calls(base, [{ to: F.vaultBase, data: call.balanceOf(F.proxyBase) }, { to: F.usdcBase, data: call.balanceOf(F.proxyBase) }], baseBlock),
    rpc.blockTime(eth, block),
  ]);
  const ethShares = uint(e[4]!), baseShares = uint(b[0]!);
  const [[ethAssets], [baseAssets]] = await Promise.all([
    rpc.calls(eth, [{ to: F.vaultEthereum, data: call.convertToAssets(ethShares) }], block),
    rpc.calls(base, [{ to: F.vaultBase, data: call.convertToAssets(baseShares) }], baseBlock),
  ]);
  const debt = rad(uint(e[0]!, 0) * uint(e[0]!, 1)), line = Number(uint(e[0]!, 3) / 10n ** 27n) / 1e18;
  const places: FoundryState['places'] = [
    { id: 'base-vault', label: 'USDC Prime vault', network: 'Base', usd: usdc(uint(baseAssets!)), shares: wad(baseShares), address: F.vaultBase, note: 'Curated by Gauntlet on Morpho. Dollar value, not share count.' },
    { id: 'test-facility', label: 'Test NFAT Facility', network: 'Ethereum', usd: wad(uint(e[5]!)), address: F.testFacility, note: 'Test facility allowed by the 3 December 2026 spell.' },
    { id: 'test-proxy', label: 'Test facility proxy', network: 'Ethereum', usd: wad(uint(e[6]!)), address: F.testFacilityProxy, note: 'Sky-owned ALM Proxy that receives the test facility funds.' },
    { id: 'ethereum-vault', label: 'USDC Prime vault', network: 'Ethereum', usd: usdc(uint(ethAssets!)), shares: wad(ethShares), address: F.vaultEthereum, note: 'First USDC Prime vault, now almost empty.' },
    { id: 'idle', label: 'Not placed', network: 'Ethereum', usd: wad(uint(e[2]!)) + usdc(uint(e[3]!)) + usdc(uint(b[1]!)), address: F.proxyEthereum, note: 'USDS and USDC waiting in the ALM Proxies on Ethereum and Base.' },
  ];
  const total = places.reduce((a, p) => a + p.usd, 0);
  return { asOf, block, baseBlock, debt, line, maxLine: Number(uint(e[1]!, 0) / 10n ** 27n) / 1e18, gap: Number(uint(e[1]!, 1) / 10n ** 27n) / 1e18, ttlHours: Number(uint(e[1]!, 2)) / 3600, places, total, difference: total - debt };
}
