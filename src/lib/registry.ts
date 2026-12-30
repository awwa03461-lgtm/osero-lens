/**
 * Every address and constant Osero Lens relies on, with the place it was read from.
 * Layers are kept apart on purpose: Osero, Sky and partner products are never added together.
 */
import type { NetworkId, PlaceId } from './drops/rules';

export type Address = `0x${string}`;
export type Layer = 'osero' | 'sky' | 'partner';

export interface Network {
  id: NetworkId; chainId: number; label: string; short: string;
  hypersync: string; rpc: string[]; rpcEnv: string; explorer: string; blockscout: string;
  susds: Address; usdc: Address; psm?: Address; confirmations: number;
}
export const NETWORKS: Record<NetworkId, Network> = {
  ethereum: { id: 'ethereum', chainId: 1, label: 'Ethereum', short: 'Eth', hypersync: 'https://eth.hypersync.xyz', rpc: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'], rpcEnv: 'RPC_ETHEREUM', explorer: 'https://etherscan.io', blockscout: 'https://eth.blockscout.com', susds: '0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD', usdc: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', confirmations: 24 },
  base: { id: 'base', chainId: 8453, label: 'Base', short: 'Base', hypersync: 'https://base.hypersync.xyz', rpc: ['https://base-rpc.publicnode.com', 'https://base.drpc.org', 'https://mainnet.base.org'], rpcEnv: 'RPC_BASE', explorer: 'https://basescan.org', blockscout: 'https://base.blockscout.com', susds: '0x5875eEE11Cf8398102FdAd704C9E96607675467a', usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', psm: '0x1601843c5E9bC251A3272907010AFa41Fa18347E', confirmations: 30 },
  arbitrum: { id: 'arbitrum', chainId: 42161, label: 'Arbitrum', short: 'Arb', hypersync: 'https://arbitrum.hypersync.xyz', rpc: ['https://arbitrum-one-rpc.publicnode.com', 'https://arbitrum.drpc.org', 'https://arb1.arbitrum.io/rpc'], rpcEnv: 'RPC_ARBITRUM', explorer: 'https://arbiscan.io', blockscout: 'https://arbitrum.blockscout.com', susds: '0xdDb46999F8891663a8F2828d25298f70416d7610', usdc: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', psm: '0x2B05F8e1cACC6974fD79A673a341Fe1f58d27266', confirmations: 40 },
  optimism: { id: 'optimism', chainId: 10, label: 'Optimism', short: 'OP', hypersync: 'https://optimism.hypersync.xyz', rpc: ['https://optimism-rpc.publicnode.com', 'https://optimism.drpc.org', 'https://mainnet.optimism.io'], rpcEnv: 'RPC_OPTIMISM', explorer: 'https://optimistic.etherscan.io', blockscout: 'https://optimism.blockscout.com', susds: '0xb5B2dc7fd34C249F4be7fB1fCea07950784229e0', usdc: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', psm: '0xe0F9978b907853F354d79188A3dEfbD41978af62', confirmations: 30 },
  unichain: { id: 'unichain', chainId: 130, label: 'Unichain', short: 'Uni', hypersync: 'https://unichain.hypersync.xyz', rpc: ['https://unichain-rpc.publicnode.com', 'https://unichain.drpc.org', 'https://mainnet.unichain.org'], rpcEnv: 'RPC_UNICHAIN', explorer: 'https://uniscan.xyz', blockscout: 'https://unichain.blockscout.com', susds: '0xA06b10Db9F390990364A3984C04FaDf1c13691b5', usdc: '0x078D782b760474a361dDA0AF3839290b0EF57AD6', psm: '0x7b42Ed932f26509465F7cE3FAF76FfCe1275312f', confirmations: 30 },
};
export const NETWORK_IDS = Object.keys(NETWORKS) as NetworkId[];

export const OSERO_CODE = 3000;
/** Range the Osero SDK accepts for partner referral codes. */
export const CODE_RANGE = { from: 3000, to: 3999 } as const;
export const KNOWN_CODES: Record<number, { label: string; layer: Layer; source: string }> = {
  3000: { label: 'Osero', layer: 'osero', source: 'Drops Terms, section 2 (Osero Code)' },
  3009: { label: 'Yield+ strategy vault', layer: 'partner', source: 'Read from the gtSkyLooping vault on Ethereum' },
};

/** Counted Places held as ERC-20 shares on Ethereum. */
export const VAULT_PLACES: { place: PlaceId; token: Address; pricing: 'erc4626-usds' | 'erc4626-susds' | 'yield-plus' }[] = [
  { place: 'gousdc', token: '0xfb3d942b51d11ea088631d8d33c6f34968ee2076', pricing: 'yield-plus' },
  { place: 'gousdt', token: '0x874d8e4de6e1a80816a1064af371cf462bd65136', pricing: 'yield-plus' },
  { place: 'yearn-usds1', token: '0x182863131F9a4630fF9E27830d945B1413e347E8', pricing: 'erc4626-usds' },
  { place: 'flex-susds', token: '0x3F21eef29B4330F400b264a26772cd0B6C495835', pricing: 'erc4626-susds' },
];

export const MORPHO: Address = '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb';
export const YIELD_STRATEGY: Address = '0xea40de595f099ca04695b0ca105499e50af77f92';

export const FOUNDRY = {
  ilk: '0x414c4c4f4341544f522d505259534d2d41000000000000000000000000000000' as Address,
  ilkName: 'ALLOCATOR-PRYSM-A',
  vat: '0x35D1b3F3D7966A1DFe207aa4514C12a259A0492B' as Address,
  autoLine: '0xC7Bdd1F2B16447dcf3dE045C4a039A60EC2f0ba3' as Address,
  usds: '0xdC035D45d973E3EC169d2276DDab16f1e407384F' as Address,
  usdcEthereum: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Address,
  usdcBase: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as Address,
  proxyEthereum: '0x6d370e359e9cbd0Fd35Bb38fAF705D84238CB884' as Address,
  proxyBase: '0x61ee4C5157AC876D1F5132Dc6832AC4896F533C9' as Address,
  vaultEthereum: '0x802148D518A6De2aF866f9A61ffB5e5C39156dB2' as Address,
  vaultBase: '0x8c1e205C408b90A0dDDbD53594049a379557c651' as Address,
  testFacility: '0x02Cb9629B0806b11202C59433eCe4e664C521128' as Address,
  testFacilityProxy: '0xBEE5C2E8436e9834e6890A528E5B294D93b2Eec7' as Address,
} as const;

const FORUM = 'https://forum.skyeco.com/t/';
export const SPELLS = [
  { date: '2026-07-16', title: 'Foundry launch', text: 'Connects the liquidity layer to the ALLOCATOR-PRYSM-A credit line. Mint and SparkLend limits of 5M USDS.', url: `${FORUM}july-16-2026-proposed-changes-to-osero-for-upcoming-spell/28023` },
  { date: '2026-09-24', title: 'Limits raised to 50M', text: 'Mint and SparkLend limits go from 5M to 50M USDS, refilling at 50M a day.', url: `${FORUM}september-24-2026-proposed-changes-to-osero-for-upcoming-spell/28224` },
  { date: '2026-10-08', title: 'USDC Prime vault on Ethereum', text: 'Adds the USDS to USDC swap and the Osero x Gauntlet USDC Prime vault with a 5M USDC cap.', url: `${FORUM}october-8-2026-proposed-changes-to-osero-for-upcoming-spell/28253` },
  { date: '2026-11-19', title: 'Base opened', text: 'Connects Ethereum and Base through Circle CCTP and adds the USDC Prime vault on Base.', url: `${FORUM}november-19-2026-proposed-changes-to-osero-for-upcoming-spell/28388` },
  { date: '2026-12-03', title: 'Test NFAT Facility', text: 'Allows transfers to a Sky-owned test facility and its proxy: 5M USDS to subscribe, 1M USDS a day by transfer.', url: `${FORUM}december-3-2026-proposed-changes-to-osero-for-upcoming-spell/28433` },
] as const;

export const HISTORY_START = '2026-01-01';
export const SITE_DISCLAIMER = 'Independent community project. Not affiliated with or endorsed by Osero.';
