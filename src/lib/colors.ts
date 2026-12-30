import type { NetworkId, PlaceId } from './drops/rules';
/** Fixed order, checked for colour-vision separation. A colour belongs to its network and never moves. */
export const NETWORK_COLOR: Record<NetworkId, string> = { ethereum: '#5A8A3C', base: '#5F5BB5', arbitrum: '#C2782A', optimism: '#9A3E72', unichain: '#0E94AD' };
export const PLACE_COLOR: Record<PlaceId, string> = { savings: '#5A8A3C', gousdc: '#5F5BB5', gousdt: '#C2782A', 'yearn-usds1': '#9A3E72', 'flex-susds': '#0E94AD', 'flex-borrow': '#667064' };
