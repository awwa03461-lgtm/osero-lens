import type { NetworkId, PlaceId } from './drops/rules';
/** Fixed order, checked for colour-vision separation. A colour belongs to its network and never moves. */
export const NETWORK_COLOR: Record<NetworkId, string> = { ethereum: '#1557EA', base: '#6EA2FB', arbitrum: '#17A56B', optimism: '#9C6BE0', unichain: '#E39A2D' };
export const PLACE_COLOR: Record<PlaceId, string> = { savings: '#1557EA', gousdc: '#17A56B', gousdt: '#E39A2D', 'yearn-usds1': '#9C6BE0', 'flex-susds': '#D4547A', 'flex-borrow': '#69738C' };
export const FLOW_COLOR = { deposited: '#1557EA', withdrawn: '#E39A2D', sent: '#9C6BE0', retagged: '#D4547A' } as const;
