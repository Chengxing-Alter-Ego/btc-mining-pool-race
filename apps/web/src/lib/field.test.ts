import { describe, expect, it, vi } from 'vitest'
import { raceState, advance, stillRace, paintRace, projectField, type Tips } from './gallop.ts'
import { silks, silk, subject } from './runners.ts'
import { formFor } from './form.ts'

function field(n: number) {
  return { rates: Array.from({ length: n }, (_, i) => i === n - 1 ? 0.25 : 0), hit: n - 1 }
}

it('R-94: each valid option has its own bilingual name and colour in every view', () => {
  expect(silks).toHaveLength(32)
  for (const zh of [true, false]) {
    const names = silks.map((_, i) => silk(i, zh))
    expect(new Set(names).size).toBe(32)
    expect(names.join(' ')).not.toMatch(/\d/)
  }
  expect(new Set(silks.map(s => s.color)).size).toBe(32)
  expect(silk(0, true)).toBe('追光')
  expect(silk(3, false)).toBe('Violet')
})

it('R-94: the replay window counts blocks, not runners, and can boost #32', () => {
  const groups = silks.map((_, i) => ({scripts:['0x'+(i+32).toString(16)]}))
  const blocks = Array.from({length:12},(_,i) => ({
    hash:String(i),parent:undefined,height:200-i,total:10n,outputs:[
      {script:groups[31].scripts[0],amount:i ? 8n : 9n}, {script:'0xff',amount:i ? 2n : 1n},
    ],
  }))
  const form = formFor(groups,blocks)
  expect(form.hits[0]).toBe(31)
  expect(form.rates).toHaveLength(32)
  expect(form.rates[31]).toBeCloseTo(1/12)
})

it('R-94: confirmed winner, explicit follow, own ticket and BTC boost have separate priority', () => {
  const f = {...field(32), mine: [21,0]}
  expect(subject(f)).toBe(21)
  expect(subject({...f, view:'wide'})).toBeNull()
  expect(subject({...f, view:0})).toBe(0)
  expect(subject({...f, view:2},31)).toBe(31)
  expect(subject(f,'pasture')).toBeNull()
  expect(subject(field(32))).toBe(31)
  expect(subject({...field(2),view:31})).toBe(1)
})

describe.each([2,4,5,6,7,12,16,24,32])('R-94: %i horses on a continuous course', n => {
  it('draws every number in a single frame, including the former nine-second cut', () => {
    const tips: Tips = {btc:45, field:field(n)}
    const race = raceState(tips)
    const labels: number[] = []
    const grad = {addColorStop(){}}
    const ctx = new Proxy({
      createLinearGradient:()=>grad,createRadialGradient:()=>grad,
      fillText:(s:string)=>labels.push(Number(s)),
    },{get:(obj,k)=> Reflect.get(obj,k) ?? (()=>{})})
    vi.stubGlobal('Path2D',class {})
    try {
      for(let i=0;i<=300;i++){
        advance(race,tips,1/30)
        if (![0,267,275,300].includes(i)) continue
        for(const w of [340,1024]){
          labels.length=0
          paintRace(ctx as unknown as CanvasRenderingContext2D,w,244,race)
          expect(labels.sort((a,b)=>a-b)).toEqual(Array.from({length:n},(_,j)=>j+1))
        }
      }
    } finally { vi.unstubAllGlobals() }
  })
  it('follows a distant horse without teleporting, cropping or moving the underlying race', () => {
    const tips: Tips = { btc:42,field:field(n) }
    const r=raceState(tips), plain=raceState(tips)
    const before = new Map<number,{x:number;y:number}>()
    let maxJump=0
    for (let t=0;t<600;t++) {
      const input={btc:42+Math.floor(t/270),field:field(n)}
      advance(r,{...input,field:{...input.field,view:t<264?n-1:0}},1/30)
      advance(plain,input,1/30)
      for(const pos of projectField(r,350)){
        const prev=before.get(pos.i)
        if(prev) maxJump=Math.max(maxJump,Math.hypot(pos.x-prev.x,pos.y-prev.y))
        if(!(pos.x>0 && pos.x<350 && pos.y<=244 && pos.y-145*pos.k>0)) throw Error('Clipped runner')
        before.set(pos.i,pos)
      }
    }
    expect(maxJump).toBeLessThan(12)
    expect(r.horses.map(h=>h.x)).toEqual(plain.horses.map(h=>h.x))
    expect(r.horses[0].focus).toBeGreaterThan(0.99)
  })
  it('keeps the champion ahead even when a different horse is pinned', () => {
    const tips: Tips={ field:{...field(n),view:0}, finish:n-1 }
    const r=raceState(tips)
    for(let i=0;i<150;i++) advance(r,tips,1/30)
    const positions=projectField(r,960)
    expect(positions).toHaveLength(n)
    expect(positions.reduce((a,b)=>a.x>b.x?a:b).i).toBe(n-1)
  })
})

it.each([12,16,32])('R-94: a quiet chain still allows overtaking throughout a %i horse pack', n => {
  const tips = {btc:5416575,field:{rates:Array<number>(n).fill(0),hit:null}}
  const race = raceState(tips)
  const front = new Set<number>()
  for(let t=0;t<n*277;t++){
    advance(race,tips,1/30)
    const positions = projectField(race,350)
    front.add(positions.reduce((a,b)=>a.x>b.x?a:b).i)
  }
  expect(front.size).toBeGreaterThanOrEqual(n*0.75)
})

it('R-94: a reduced-motion frame can follow a horse without advancing the race', () => {
  const r = raceState({field:field(32)})
  const positions = r.horses.map(h => h.x)
  stillRace(r,{field:{...field(32),view:0}})
  expect(r.horses[0].focus).toBe(1)
  stillRace(r,{field:{...field(32),view:31}})
  expect(r.horses[0].focus).toBe(0)
  expect(r.horses[31].focus).toBe(1)
  stillRace(r,{field:{...field(32),view:'wide'}})
  expect(r.close).toBe(0)
  expect(r.t).toBe(0)
  expect(r.horses.map(h=>h.x)).toEqual(positions)
})
