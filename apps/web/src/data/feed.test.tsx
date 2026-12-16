import { time } from '../lib/names.ts'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { copies, languages } from '../copy/index.ts'
import { createTestnet, connectNetwork } from './testnet.ts'
import { readBets, readRoster, readSnapshot, readTarget, roundId } from './feed.ts'

const hash = (c: string) => '0x' + c.repeat(64)
const at = { height: 100, hash: hash('a'), medianMs: 52000, timeMs: 70000 }
const pool = hash('1')
const period = '18446744073709551615'
const lockHash = hash('2')
const point = hash('3') + ':0'
const round = {
  pool,
  period,
  phase: 'open',
  outcome: 'waiting',
  height: 840000,
  count: 1,
  groups: [
    { name: 'First', members: [{ script: '0x51' }] },
    { name: 'Second', members: [{ script: '0x52' }] },
  ],
  openingConfirmations: 30,
  openingConfirmed: true,
  roundRef: point,
  terms: {
    maxBets: 2,
    minStake: '30000000000',
    betDeadline: 1000,
    sealDeadline: 2200,
    resultDeadline: 10000,
    refundWait: 7200,
    rakeBps: 200,
    resultDepth: 5,
    currentSpv: true,
  },
  remainingCarry: '9007199254740993',
  carry: '9007199254740993',
  fresh: '30000000001',
  stakes: ['30000000001', '0'],
}
const page = { at, items: [round], nextCursor: null }
const base = { readOnly: true, status: 'ready', checkedAt: 70 }
const live = {
  ...base,
  ckb: at,
  account: null,
  network: 'FixtureNet',
  now: 70,
  genesis: hash('4'),
  bitcoin: { status: 'ready', block: { height: 839999 }, checkedAt: 70 },
  deployment: { pools: [pool] },
  lobby: [round],
  rounds: page,
  confirmations: 24,
}
const bet = {
  pool,
  period,
  lockHash,
  outpoint: point,
  choice: 0,
  stake: '30000000001',
  state: 'returnable',
  paid: null,
  transaction: null,
  outputIndex: null,
  refundAfter: 2200,
}
const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe.each(languages)('6.3: read-only feed (%s)', (lang) => {
  const t = copies[lang]
  function html(input: unknown) {
    vi.stubGlobal('location', { search: '?lang=' + lang + '&race=1048&replay=normal' })
    const data = readSnapshot(input)
    return renderToStaticMarkup(
      <App source={{ ...createTestnet(), getSnapshot: () => ({ data, status: data.status }) }} />,
    )
  }
  it('R-94: one ticket board, plain opening status and a distinct CKB testnet label', () => {
    const view = html({ ...live, network:'Testnet3' })
    expect(view).toContain('CKB Testnet')
    expect(view).toContain('class="race-book')
    expect(view).toContain(t.zh ? '开局已确认' : 'Opening confirmed')
    expect(view).not.toContain('30 / 24')
    expect(view).not.toContain('本期输出')
    expect(view).not.toContain('收款组')
    const waiting = { ...round, openingConfirmed:false, openingConfirmations:20 }
    expect(html({ ...live, lobby:[waiting], rounds:{ ...page, items:[waiting] } }))
      .toContain(t.zh ? '还差 4 个 CKB 确认' : '4 more CKB confirmations')
  })
  it('R-94: renders the actual groups, opening depth, full period and integer shannons', () => {
    const view = html(live)
    for (const key of [
      'FixtureNet',
      period,
      '0x51',
      'Second',
      '90,072,292.54740994',
      '300.00000001',
      t.zh ? '开局已确认' : 'Opening confirmed',
      t.readOnly,
    ])
      expect(view).toContain(key)
    for (const key of ['12.5%', '#1048', 'data-replay-trigger', 'data-ticket', 'Testnet4', t.virtual, t.playground, 'mode=playground'])
      expect(view).not.toContain(key)
  })
  it('distinguishes chain observations without a deployment from an empty configured pool', () => {
    const view = html({ ...live, status: 'unconfigured', deployment: null, lobby: null, rounds: null })
    expect(view).toContain(t.feed.unconfigured)
    expect(view).toContain('839,999')
    expect(view).not.toContain(t.disconnected)
    expect(view).not.toContain(t.feed.lookup)
    const empty = html({ ...live, lobby: [], rounds: { ...page, items: [] } })
    expect(empty).toContain(t.feed.empty)
    for (const screen of [view, empty]) {
      expect(screen).not.toContain('mode=playground')
      expect(screen).not.toContain(t.playground)
    }
  })
  it('R-94: shares the race schedule and preserves display IDs beyond JS period precision', () => {
    const past = { ...round, phase: 'ready', outcome: 'refund', fee: '0', settlement: hash('8'), period: '1', event: 12 }
    const current = { ...round, event: 17 }
    const plan = { event: 18, pool: hash('9'), period: '1', opens: 2500, height: 101 }
    const snapshot = { ...live, deployment: { pools: [hash('9'), pool] }, lobby: [current], plans: [plan], rounds: { ...page, items: [past, current] } }
    const view = html(snapshot)
    for (const key of [t.all,t.live,t.future,t.past,t.search,'#12','#17','#18','>B</span>'])
      expect(view).toContain(key)
    expect(view.indexOf('data-id="' + pool + ':' + period + '"')).toBeLessThan(view.indexOf('data-id="' + pool + ':1"'))
    expect(view).not.toContain('past-periods')
    expect(() => readSnapshot({ ...live, deployment: { pools: [pool, pool] } })).toThrow()
    for(const patch of [{event:0},{event:12},{period:'0'},{pool},{height:-1}]){
      expect(() => readSnapshot({...snapshot,plans:[{...plan,...patch}]})).toThrow()
    }
    expect(() => readSnapshot({...snapshot,lobby:[{...current,event:13}]})).toThrow()
  })
  it('6.3: uses optional Bitcoin art inputs without allowing them to break the feed', () => {
    const hash = '0'.repeat(44)+'3e7c52a5e6a861e68c0d'
    const block = { height: 839999, hash, outputs: [{},{}], total: '1234567' }
    const read = (raw: unknown) => readSnapshot({ ...live, bitcoin: { ...live.bitcoin, block: raw } }).bitcoin
    expect(read(block).art).toEqual({ hash, outputs: 2, total: 1234567 })
    expect(read({ ...block, hash:'not-a-hash' }).art).toBeUndefined()
    expect(read({ ...block, total:'Infinity' }).art).toBeUndefined()
    expect(read(live.bitcoin.block).art).toBeUndefined()
  })
  it('R-94: each schedule card shows its own BTC target across periods, plans and pools', () => {
    const current = { ...round, event: 23, height: 5416576 }
    const second = { ...round, pool: hash('5'), event: 24, height: 5416591 }
    const past = { ...round, event: 12, period: '2', height: 5416440, phase: 'ready',
      outcome: 'refund', fee: '0', settlement: hash('8') }
    const plan = { event: 25, pool: hash('9'), period: '1', opens: 2500, height: 5416599 }
    const view = html({ ...live, deployment: { pools: [pool, second.pool, plan.pool] },
      lobby: [current, second], plans: [plan], rounds: { ...page, items: [past, current, second] } })
    for (const item of [current, second, past, plan]) {
      const card = view.split('data-id="' + roundId(item) + '"')[1]?.split('</button>')[0]
      expect(card).toContain(t.zh ? 'BTC 目标' : 'BTC target')
      expect(card).toContain('#' + item.height.toLocaleString('en-US'))
      expect(card).not.toContain('#839,999')
    }
  })
  it('R-94: keeps twelve concurrent events together and pages older results without a carousel', () => {
    const pools = Array.from('123456789abc', hash)
    const current = pools.map((pool, i) => ({ ...round, pool, event: i+2 }))
    const past = { ...round, phase: 'ready', outcome: 'refund', fee: '0', settlement: hash('8'), period: '1', event: 1 }
    const view = html({ ...live, deployment: { pools }, lobby: current, rounds: { ...page, items: [past,...current] } })
    expect(view).toContain('class="strip schedule-grid"')
    expect(view.match(/class="room"/g)).toHaveLength(12)
    for (const item of current) expect(view).toContain('data-id="' + item.pool + ':' + period + '"')
    expect(view).not.toContain('data-id="' + pool + ':1"')
    expect(view).toContain('1 / 2')
    for (const action of [t.prev, t.next]) expect(view).toContain('aria-label="' + action + '"')
  })
  it('R-94: a plan without an opening cannot show a ticket or confirmed pot', () => {
    const plan = { event: 9, pool, period: '1', opens: 2500, height: 101 }
    const view = html({...live, lobby:[], rounds:{...page,items:[]}, plans:[plan]})
    expect(view).toContain('#9')
    expect(view).toContain(t.starts)
    expect(view).not.toContain('live-ticket')
    expect(view).not.toContain(t.feed.active)
    expect(view).toContain('class="wind"')
  })
  it('R-96: separates the scheduled cutoff, CKB seal and confirmed refund request', () => {
    const pending = { ...round, phase: 'refundPending', sealedAt: 2300, requestAt: 11000 }
    const view = html({ ...live, lobby: [pending], rounds: { ...page, items: [pending] } })
    for (const key of [t.feed.pending, t.sealTx, t.resultAt, t.confirmedAt, time(2300, t.zh), time(11000, t.zh)])
      expect(view).toContain(key)
    expect(view).not.toContain(t.feed.outcome.refund)
  })
  it('6.3: a closed pool still shows its last carry and settled transaction', () => {
    const item = {
      ...round,
      phase: 'closed',
      outcome: 'carry',
      settlement: hash('6'),
      fee: '0',
      remainingCarry: '9007229254740994',
    }
    const view = html({ ...live, lobby: [], rounds: { ...page, items: [item] } })
    expect(view).toContain('class="wind"')
    expect(view).not.toContain('live-ticket')
    expect(view).toContain(t.feed.outcome.carry)
    expect(view).toContain(t.feed.retained)
    expect(view).toContain(hash('6'))
  })
  it('shows a settled period even with an empty lobby and flags stale Bitcoin independently', () => {
    const view = html({
      ...live,
      bitcoin: { ...live.bitcoin, status: 'stale' },
      lobby: [],
      rounds: {
        ...page,
        items: [{ ...round, phase: 'ready', outcome: 'refund', settlement: hash('5'), fee: '0' }],
      },
    })
    expect(view).toContain(t.feed.outcome.refund)
    expect(view).toContain(t.feed.btcStale)
    expect(view).toContain(hash('5'))
  })
})

it('6.3: rejects a broken feed instead of showing defaults or unsafe amounts', () => {
  for (const patch of [
    { readOnly: false },
    { account: {} },
    { lobby: null },
    { ckb: null },
    { checkedAt: Number.MAX_SAFE_INTEGER },
    { rounds: { ...page, at: { ...at, hash: hash('b') } } },
    { lobby: [{ ...round, phase: 'sealed', sealedAt: null }] },
    { lobby: [{ ...round, fresh: 1.2 }] },
    { lobby: [{ ...round, stakes: ['1'] }] },
    { lobby: [{ ...round, period: 42 }] },
  ])
    expect(() => readSnapshot({ ...live, ...patch })).toThrow()
})
it('R-96: keeps expiry distinct from an actual payment to the requested lock', () => {
  const bets = (b: unknown) => readBets({ ...base, at, items: [b], nextCursor: null }, { lockHash })
  expect(bets(bet).items[0].paid).toBeNull()
  const refund = { ...bet, state: 'returned', transaction: hash('6'), outputIndex: 0, paid: bet.stake }
  expect(bets(refund).items[0].paid).toBe(30000000001n)
  for (const patch of [
    { lockHash: pool },
    { paid: null },
    { paid: null, outputIndex: null },
    { state: 'returnable' },
    { transaction: null },
    { outputIndex: null },
    { paid: '3.5' },
  ])
    expect(() => bets({ ...refund, ...patch })).toThrow()
  expect(() => readBets({ ...base, at, items: [bet], nextCursor: null }, { pool, period: '2' })).toThrow()
})
it('R-101: binds provisional Bitcoin observations and roster to the selected round', () => {
  const selected = readSnapshot(live).lobby![0]
  expect(roundId(selected)).toBe(pool + ':' + period)
  const observed = {
    ...base,
    at,
    height: 840000,
    depth: 3,
    target: {
      provisional: true,
      proofStatus: 'unverified',
      height: 840000,
      hit: 0,
      hash: 'a'.repeat(64),
      groupSats: ['100', '0'],
      total: '100',
    },
  }
  expect(readTarget(observed, selected)?.groupSats).toEqual([100n, 0n])
  expect(readTarget({ ...observed, target: null, depth: 0 }, selected)).toBeNull()
  for (const patch of [{ height: 840001 }, { hit: 2 }, { provisional: false }, { groupSats: ['0'] }])
    expect(() => readTarget({ ...observed, target: { ...observed.target, ...patch } }, selected)).toThrow()
  const roster = { ...round, roster: [point] }
  expect(readRoster({ ...base, at, round: roster }, selected)).toEqual([point])
  expect(() =>
    readRoster({ ...base, at, round: { ...roster, roundRef: hash('7') + ':0' } }, selected),
  ).toThrow()
})
it('R-56: retries from page one on an expired cursor and never appends a different fork', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply({}, 409))
    .mockResolvedValueOnce(reply({ ...base, ...page }))
  const source = createTestnet('', request)
  const result = await source.page('rounds', 'old', new AbortController().signal)
  expect(request.mock.calls.map((c) => c[0])).toEqual(['/v1/rounds?cursor=old', '/v1/rounds'])
  expect(result.restarted).toBe(true)
})
it('6.3: subscribes once, keeps the last anchor offline and replaces it after recovery', async () => {
  vi.useFakeTimers()
  const request = vi
    .fn()
    .mockResolvedValueOnce(reply({ status: 'syncing' }, 503))
    .mockResolvedValueOnce(reply(live))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(
      reply({ ...live, ckb: { ...at, height: 99 }, rounds: { ...page, at: { ...at, height: 99 } } }),
    )
  const s = createTestnet('http://localhost:8787/', request)
  expect(request).not.toHaveBeenCalled()
  const off = s.subscribe(() => {})
  const other = s.subscribe(() => {})
  await vi.advanceTimersByTimeAsync(1)
  expect(s.getSnapshot()?.status).toBe('syncing')
  await vi.advanceTimersByTimeAsync(20000)
  expect(s.getSnapshot()?.status).toBe('ready')
  await vi.advanceTimersByTimeAsync(20000)
  expect(s.getSnapshot()?.status).toBe('stale')
  expect(s.getSnapshot()?.data?.ckb.height).toBe(100)
  other()
  await vi.advanceTimersByTimeAsync(20000)
  expect(s.getSnapshot()?.data?.ckb.height).toBe(99)
  expect(request.mock.calls[0][0]).toBe('http://localhost:8787/v1/snapshot')
  off()
  await vi.advanceTimersByTimeAsync(60000)
  expect(request).toHaveBeenCalledTimes(4)
})
it('6.3: ignores a late response after leaving testnet', async () => {
  let resolve!: (r: Response) => void
  const request = vi.fn(
    () =>
      new Promise<Response>((done) => {
        resolve = done
      }),
  )
  const s = createTestnet('', request)
  const off = s.subscribe(() => {})
  off()
  resolve(reply(live))
  await new Promise((done) => setTimeout(done, 0))
  expect(s.getSnapshot()?.data).toBeFalsy()
})

it('6.3: separates a stale feed with no deployment from unavailable Bitcoin', () => {
  const data = readSnapshot({
    ...live,
    status: 'stale',
    deployment: null,
    rounds: null,
    lobby: null,
    bitcoin: { block: null, checkedAt: 0, status: 'unavailable' },
  })
  expect(data.status).toBe('stale')
  expect(data.bitcoin.height).toBeNull()
  expect(data.lobby).toBeNull()
})
it('6.3: ignores cached browser credentials and accepts only the configured feed origin', async () => {
  vi.stubGlobal('location', { search: '?feed=https://example.org&lockHash=' + lockHash })
  const request = vi.fn().mockResolvedValue(reply(live))
  const s = createTestnet('', request)
  await s.get('snapshot', new AbortController().signal)
  expect(request).toHaveBeenCalledWith(
    '/v1/snapshot',
    expect.objectContaining({ credentials: 'omit', cache: 'no-store', redirect: 'error' }),
  )
})

describe.each(languages)('R-94: deployed testnet entry (%s)', (lang) => {
  const t = copies[lang]
  function view(count: number, now: number, stale = false) {
    vi.stubGlobal('location', { search: '?lang=' + lang + '&network=testnet3' })
    const source = connectNetwork('?network=testnet3')
    const profile = { ...source.profile!, manifest: { ...source.profile!.manifest, deployment: {} as never } }
    const item = {
      ...round,
      count,
      terms: { ...round.terms, leadBlocks: 6 },
      height: 840020,
      openingRef: point,
      mappingBytes: '0x51',
      termsHash: hash('c'),
    }
    const data = readSnapshot({ ...live, now, lobby: [item], rounds: { ...page, items: [item] } })
    return renderToStaticMarkup(
      <App
        source={{ ...source, profile, getSnapshot: () => ({ data, status: stale ? 'stale' : data.status }) }}
      />,
    )
  }
  it('offers a labelled ticket without a conflicting read-only message', () => {
    const html = view(1, 100)
    expect(html).toContain('data-ckb="' + live.ckb.height + '"')
    expect(html).toContain('data-btc="' + live.bitcoin.block.height + '"')
    const delayed = view(1, 100, true)
    expect(delayed).toContain('class="wind"')
    expect(delayed).not.toContain('data-ckb="')
    expect(delayed).not.toContain('data-btc="')
    expect(html).toContain('live-ticket')
    expect(html).toContain('connect-wallet')
    expect(html).not.toContain('UniSat')
    expect(delayed).not.toContain('connect-wallet')
    expect(html).toContain(t.feed.active)
    expect(html).not.toContain(t.readOnly)
    expect(html).not.toContain(t.feed.outcome.waiting)
    expect(html).toContain('inputMode="decimal"')
    expect(html).toContain('300 CKB')
    expect(html).toContain('data-round="' + pool + ':' + period + '"')
  })
  it('explains full rosters and protects the final minute and stale snapshots', () => {
    expect(view(2, 200)).toContain(lang === 'zh-CN' ? '名额已满' : 'Roster full')
    for (const html of [view(2, 200), view(1, 940), view(1, 200, true)]) {
      expect(html).not.toContain('live-ticket')
      expect(html).not.toContain(t.readOnly)
    }
  })
})
