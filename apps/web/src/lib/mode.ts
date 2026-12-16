import type { Language } from '../copy/index.ts'
import type { PlayerSource } from '../data/index.ts'
import { restoreReplay } from './replay.ts'

export async function loadSource(
  search: string,
  load = () => import('../data/sample/index.ts'),
  connect = () => import('../data/testnet.ts'),
): Promise<PlayerSource> {
  const modes = new URLSearchParams(search).getAll('mode')
  if (modes.length !== 1 || modes[0] !== 'playground') {
    const mod = await connect()
    return mod.connectNetwork ? mod.connectNetwork(search) : mod.testnet
  }
  const source = (await load()).createDemoSource()
  restoreReplay(search, source.demo.playback)
  return source
}

// Keep safe return fields from bookmarked practice links, including older ones.
export function leavePlayground(search: string, lang: Language) {
  const from = new URLSearchParams(search)
  const params = new URLSearchParams({ lang })
  const network = from.get('network')
  if (network === 'mainnet' || network === 'testnet3') params.set('network', network)
  const view = from.get('fromView')
  const race = from.get('fromRace')
  if (view && ['trends', 'ranks', 'bets'].includes(view)) params.set('view', view)
  if (race && /^[1-9]\d*$/.test(race) && Number.isSafeInteger(Number(race))) params.set('race', race)
  return '?' + params
}
