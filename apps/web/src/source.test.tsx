import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { copies, languages } from './copy/index.ts'
import { Schedule } from './components/RoundHeader.tsx'
import { withDemo, source as demoSource, lobby } from './demo-test.tsx'
import { createDemoSource } from './data/sample/index.ts'
import { testnet } from './data/testnet.ts'
import type { PlayerSource } from './data/index.ts'
import { restoreReplay } from './lib/replay.ts'

afterEach(() => vi.unstubAllGlobals())

describe.each(languages)('6.3: player data isolation (%s)', (lang) => {
  const t = copies[lang]
  const search = '?lang=' + lang + '&race=1048&replay=normal&step=await-target&mode=demo'
  it('keeps the demo interactive without a wallet or backend', () => {
    const source = createDemoSource()
    vi.stubGlobal('location', { search })
    restoreReplay(search, source.demo.playback)
    const html = renderToStaticMarkup(<App source={source} />)
    expect(html).toContain(t.waiting.text)
    expect(html.match(/data-scenario=/g)).toHaveLength(13)
    expect(html).toContain('data-autoplay')
    expect(createDemoSource().demo.playback.getPlayback().stepIndex).toBe(0)
  })
  it('never restores a demo from query parameters when testnet is disconnected', () => {
    vi.stubGlobal('location', { search })
    restoreReplay(search, testnet.demo?.playback)
    const html = renderToStaticMarkup(<App source={testnet} />)
    expect(html).toContain(t.disconnected)
    expect(html).not.toContain('#1048')
    expect(html).toContain(t.enter)
    expect(html).toContain('mode=playground')
    expect(html).not.toContain('data-replay-trigger')
    expect(html).not.toContain('data-ticket')
    expect(html).not.toContain(t.reportExample)
  })
  it('uses the same player with a read-only snapshot and no demo capabilities', () => {
    const snapshot = createDemoSource().getSnapshot()
    const round = { ...snapshot.lobby[0], event: 764321 }
    const data = { ...snapshot, network: 'FixtureNet', lobby: [round], account: null }
    const source: PlayerSource = { ...testnet, getSnapshot: () => data }
    vi.stubGlobal('location', { search })
    const html = renderToStaticMarkup(<App source={source} />)
    expect(html).toContain('764321')
    expect(html).toContain('FixtureNet')
    expect(html).not.toContain(t.virtual)
    expect(html).toContain(t.playground)
    expect(html).not.toContain('data-replay-trigger')
    expect(html).not.toContain('data-ticket')
    expect(html).not.toContain('12.5%')
    expect(html).not.toContain('Testnet4')
  })
})

it('6.3: the schedule follows the practice roster and resets without changing the original lobby', () => {
  const game = demoSource.demo.playRound(lobby[0], 0, 60000000000n)!
  const settled = game.steps.at(-1)!.view
  const show = (practice?: typeof settled) =>
    renderToStaticMarkup(
      withDemo(<Schedule r={practice ?? lobby[0]} now={lobby[0].now} pick={() => {}} practice={practice} />),
    )
      .split('class="room"')[1]
      .split('</button>')[0]
  expect(show(settled)).toContain('129,000 CKB')
  expect(show(settled)).toContain('status settled')
  expect(show()).toContain('128,400 CKB')
  expect(show()).toContain('status betting_open')
})
