import type { PlayerSource } from './index.ts'

// No deployment or operator feed is configured yet. Never supply sample data
// while a connection is unavailable, even if the URL contains a replay link.
export const testnet: PlayerSource = {
  kind: 'testnet',
  demo: null,
  getSnapshot: () => null,
  subscribe: () => () => {},
}
