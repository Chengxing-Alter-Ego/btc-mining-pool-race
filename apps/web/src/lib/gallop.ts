// Distances are in track coordinates. Positive x is down the track, y=0 is the ground.
type Point = { x: number; y: number }
export type Tips = { ckb?: number; btc?: number | null }
type Paint = string | CanvasGradient
type Pen = CanvasRenderingContext2D
const { sin, cos, PI, min, max } = Math
const turn = 2 * PI
const wrap = (t: number, length = 1) => t - length * Math.floor(t / length)
export function pulse(before: Tips, after: Tips) {
  if (before.btc != null && after.btc != null && after.btc > before.btc) return 2
  if (before.ckb != null && after.ckb != null && after.ckb > before.ckb) return 1
  return 0
}

// A transverse gallop. The toe travels back with the ground, then folds, swings and extends.
// Each sample is a tenth of one stride. Interpolate across the end just like any other joint.
const front = [
  [32, 0],
  [0, 0],
  [-32, 0],
  [-49, -14],
  [-35, -35],
  [-9, -44],
  [32, -39],
  [60, -31],
  [73, -18],
  [62, -5],
]
const back = [
  [34, 0],
  [2, 0],
  [-30, 0],
  [-60, -10],
  [-74, -26],
  [-58, -31],
  [-29, -29],
  [9, -23],
  [37, -16],
  [51, -7],
]
export function hoof(t: number, fore: boolean): Point {
  const poses = fore ? front : back
  const pos = wrap(wrap(t) * poses.length, poses.length),
    i = Math.floor(pos),
    u = pos - i
  function axis(j: number) {
    const get = (k: number) => poses[wrap(i + k, poses.length)][j]
    const a = get(0),
      b = get(1)
    const m = (b - get(-1)) / 2,
      n = (get(2) - a) / 2
    return a + u * (m + u * (3 * (b - a) - 2 * m - n + u * (m + n - 2 * (b - a))))
  }
  return { x: axis(0), y: min(0, axis(1)) }
}
const paths = new Map<string, Path2D>()
function shape(c: Pen, d: string, paint: Paint, edge?: string, width = 1) {
  let path = paths.get(d)
  if (!path) {
    path = new Path2D(d)
    paths.set(d, path)
  }
  c.fillStyle = paint
  c.fill(path)
  if (edge) {
    c.lineWidth = width
    c.strokeStyle = edge
    c.stroke(path)
  }
}
function gradient(c: Pen, x: number, y: number, dx: number, dy: number, ...colors: string[]) {
  const g = c.createLinearGradient(x, y, dx, dy)
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}
function ellipse(c: Pen, p: Point, w: number, h: number, paint: Paint) {
  c.fillStyle = paint
  c.beginPath()
  c.ellipse(p.x, p.y, w, h, 0, 0, turn)
  c.fill()
}
function line(c: Pen, x: number, y: number, u: number, v: number, paint: Paint, width = 1) {
  c.strokeStyle = paint
  c.lineWidth = width
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(u, v)
  c.stroke()
}

// Taper each segment along its local axis. The joints use a fixed bend direction:
// the front knee folds forward, the rear hock folds back, the stifle points forward.
function segment(c: Pen, a: Point, b: Point, w: number, h: number, base: Paint, rim: string) {
  const d = Math.hypot(b.x - a.x, b.y - a.y)
  c.save()
  c.translate(a.x, a.y)
  c.rotate(Math.atan2(b.y - a.y, b.x - a.x))
  c.beginPath()
  c.moveTo(0, -w)
  c.quadraticCurveTo(0.54 * d, -0.72 * w - 0.45 * h, d, -h)
  c.arc(d, 0, h, -PI / 2, PI / 2)
  c.bezierCurveTo(0.56 * d, h, 0.44 * d, 1.16 * w, 0, w)
  c.arc(0, 0, w, PI / 2, 1.5 * PI)
  c.fillStyle = base
  c.fill()
  c.lineWidth = 0.85
  c.strokeStyle = rim
  c.stroke()
  c.beginPath()
  c.moveTo(-1, -w * 0.8)
  c.quadraticCurveTo(0.45 * d, -w * 0.9, d - 1, -h * 0.7)
  c.quadraticCurveTo(d * 0.4, -w * 0.25, -1, -w * 0.8)
  c.fillStyle = rim
  c.fill()
  c.restore()
}
function leg(c: Pen, root: Point, phase: number, fore: boolean, near: boolean, color: string, mid: string) {
  const shoe = hoof(phase, fore)
  shoe.x += fore ? 39 : -43
  const swing = max(0, -shoe.y / 42)
  const ankle = { x: shoe.x - 3 + 9 * swing, y: shoe.y - 9 }
  const bend = fore ? 1 : -1
  const a = { x: root.x + (fore ? -10 : 15) + (ankle.x - root.x) * 0.21, y: root.y + (fore ? 19 : 23) }
  const dx = ankle.x - a.x,
    dy = ankle.y - a.y,
    d = max(1, Math.hypot(dx, dy))
  const lift = Math.sqrt(max(0, 31 * 31 - (d * d) / 4))
  const b = { x: a.x + dx * 0.5 + (dy / d) * lift * bend, y: a.y + dy * 0.5 - (dx / d) * lift * bend }
  const edge = color + (near ? 'a6' : '53')
  const base = near ? gradient(c, root.x, root.y, ankle.x, ankle.y, mid, '#101925', '#040a12') : '#0b1621'
  segment(c, root, a, fore ? 12 : 16, fore ? 7 : 10, base, edge)
  segment(c, a, b, fore ? 7 : 8, 4, base, edge)
  segment(c, b, ankle, 3.05, 2.65, base, edge)
  segment(c, ankle, { x: shoe.x, y: shoe.y - 4 }, 3, 2.5, base, edge)
  c.save()
  c.translate(shoe.x, shoe.y)
  c.rotate(swing * 0.88)
  shape(c, 'M-4 0 L-3 -6 Q0 -7 3 -6 L7 -1 L6 0 Z', '#111923', edge)
  line(c, -3, 0, 6, 0, near ? color : edge, 1.3)
  c.restore()
}
function hair(c: Pen, x: number, y: number, t: number, color: string, tail: boolean) {
  const count = tail ? 12 : 18
  for (let i = 0; i < count; i++) {
    const v = i / count,
      f = t * 8 - v * 2.6
    const sx = x - (tail ? 2 : 38) * v,
      sy = y + v * (tail ? 10 : 33)
    const len = (tail ? 109 : 89) * (1 - 0.27 * sin(i * 4.8) ** 2) + 9 * sin(f * 0.4)
    const end = sy + (tail ? 15 : 0) + 14 * sin(f + 1) + 6 * cos(3.5 * i + t)
    c.beginPath()
    c.moveTo(sx, sy)
    c.bezierCurveTo(sx - 24, sy - 13 + 7 * sin(f), sx - len * 0.67, end + 17 * cos(f), sx - len, end)
    c.bezierCurveTo(sx - len * 0.62, end + 12 * cos(f), sx - 20, sy - 3 + 5 * sin(f), sx + 3, sy + 5)
    c.fillStyle = i % 4 === 0 ? color + 'cc' : i % 2 ? '#09161be3' : color + '68'
    c.fill()
    c.lineWidth = 0.65
    c.strokeStyle = color + (i % 3 ? '50' : 'df')
    c.stroke()
  }
}
const coats = [
  ['#ff994d', '#99401b', '#3b1d20', '#ffdb96'],
  ['#48ecff', '#207897', '#0d3144', '#c0ffff'],
  ['#d5fc53', '#586f3a', '#1a2b2a', '#f0ffb0'],
]
function runner(c: Pen, lane: number, time: number, step: number) {
  const [edge, mid, shade, light] = coats[lane]
  const f = step * turn,
    rise = -4 * cos(f - 0.75),
    pitch = sin(f - 1.5) * 0.065
  const hip = { x: -43, y: -78 + rise - pitch * 43 },
    shoulder = { x: 39, y: -78 + rise + pitch * 39 }
  c.lineJoin = 'round'
  c.lineCap = 'round'
  leg(c, hip, step, false, false, edge, mid)
  leg(c, shoulder, step - 0.31, true, false, edge, mid)
  c.save()
  c.translate(0, rise)
  c.rotate(pitch)
  hair(c, -59, -87, time, edge, true)
  const coat = gradient(c, -8, -106, 0, -51, edge, mid, shade, '#081221')
  // Croup, barrel and withers.
  shape(
    c,
    'M-65 -82 C-63 -102 -45 -106 -26 -99 C-4 -94 7 -100 23 -103 Q49 -105 58 -85 C65 -60 32 -50 7 -53 C-12 -54 -24 -66 -36 -60 Q-66 -49 -65 -82Z',
    coat,
    edge + 'c9',
    1.3,
  )
  shape(
    c,
    'M-62 -85 Q-47 -109 -18 -95 Q-29 -88 -34 -72 Q-33 -91 -62 -85 M-20 -93 Q1 -87 30 -98 Q4 -78 -20 -93',
    light + '65',
  )
  shape(c, 'M-33 -90 Q-22 -60 21 -62 L42 -74 C32 -46 -22 -49 -33 -90', '#030d185e')
  shape(c, 'M-22 -82 Q6 -73 25 -91 Q9 -62 -22 -82', edge + '30')
  // A neck reaching forward on each beat, with the head nodding independently.
  c.save()
  c.translate(30, -88)
  c.rotate(0.055 * cos(f) + 0.035 * sin(time * 1.1))
  hair(c, 44, -47, time + 0.5, edge, false)
  const neck = gradient(c, 21, -43, 43, 3, edge, mid, shade, '#08111c')
  shape(c, 'M-15 -12 C6 -23 14 -58 46 -49 L56 -38 Q39 -29 29 5 C23 25 2 26 -8 16 Q9 -8 -15 -12Z', neck)
  shape(c, 'M-13 -12 C11 -33 20 -57 47 -49 Q26 -50 14 -27Z M12 -17 L40 -43 Q27 -24 18 -4Z', light + 'b5')
  shape(c, 'M6 11 Q32 -7 41 -35 Q36 -6 26 5 L19 13Z', edge + '68')
  c.translate(44, -40)
  c.rotate(0.09 * sin(f + 0.8))
  // Ears, forehead, cheek, blaze, soft muzzle, eye and nostril.
  shape(
    c,
    'M-4 -4 Q-9 -14 -4 -22 L3 -11 L9 -21 Q11 -13 8 -9 Q19 -6 20 0 L39 18 Q41 26 33 30 Q28 31 23 25 L12 18 Q1 21 -6 10 Q-11 5 -4 -4Z',
    gradient(c, 12, -10, 2, 19, mid, shade, '#061019'),
    edge,
    1.25,
  )
  shape(c, 'M5 -10 Q19 -9 21 1 L36 16 L26 11 L17 2 L14 -3Z M-6 2 Q-2 17 12 14 Q4 20 -3 13Z', light + 'd8')
  shape(c, 'M-3 -2 Q-2 -5 9 0 Q13 5 7 11 Q-4 11 -3 -2Z', edge + '43')
  shape(c, 'M7 0 L17 1 Q14 7 7 0', light)
  ellipse(c, { x: 13, y: 2 }, 1.5, 1.5, '#ffffff')
  ellipse(c, { x: 33, y: 21 }, 2.2, 1.65, '#000')
  line(c, 27, 25, 36, 26, edge + 'af')
  c.restore()
  c.restore()
  leg(c, hip, step - 0.15, false, true, edge, mid)
  leg(c, shoulder, step - 0.46, true, true, edge, mid)
  // Blend the upper limbs back into the coat.
  c.save()
  c.translate(0, rise)
  c.rotate(pitch)
  shape(
    c,
    'M-59 -77 Q-60 -103 -30 -92 Q-43 -85 -29 -63 Q-59 -54 -59 -77 M24 -80 Q29 -100 51 -87 Q57 -72 31 -61Z',
    coat,
  )
  shape(c, 'M-58 -80 Q-52 -98 -33 -92 Q-53 -89 -58 -67 M29 -73 Q34 -97 48 -90 Q36 -85 29 -73', light + '97')
  c.restore()
  for (let i = 0; i < 14; i++) {
    const age = wrap(step + i / 14),
      x = 38 - 308 * age
    ellipse(
      c,
      { x, y: -age * (1 - age) * (15 + ((i * 43) % 118)) },
      1.4 + 0.75 * sin(i),
      0.9,
      edge + (age < 0.35 ? 'b0' : '50'),
    )
  }
}

function stadium(c: Pen, w: number, time: number, sweep: number, accent: string) {
  c.fillStyle = gradient(c, 0, 0, 0, 244, '#070d1d', '#14283b', '#223342', '#101824', '#07111a')
  c.fillRect(0, 0, w, 244)
  const moon = w * 0.7 + 18 * cos(time * 0.14),
    y = 64 + 6 * sin(time * 0.18)
  const aura = c.createRadialGradient(moon, y, 10, moon, y, 150)
  aura.addColorStop(0, accent + '65')
  aura.addColorStop(1, accent + '00')
  ellipse(c, { x: moon, y }, 153, 153, aura)
  for (let i = 0; i < 8; i++) {
    c.beginPath()
    c.arc(moon, y, 46 + i * 6, PI * (0.8 + 0.055 * i) + 0.06 * sin(time * 0.47), PI * (1.95 + 0.04 * i))
    c.strokeStyle = accent + (i === 0 ? 'bb' : '25')
    c.lineWidth = i === 0 ? 1.7 : 0.65
    c.stroke()
  }
  for (let i = 0; i < 70; i++) {
    const x = wrap(i * 113.41 + i * i * 0.95 - 7 * time, w)
    ellipse(c, { x, y: 5 + ((i * 47) % 89) }, 0.85, 0.7, '#dbffff77')
  }
  for (let i = 0; i < 2; i++) {
    const v = 32 + i * 9
    for (let k = 0; k < w / v + 2; k++) {
      const x = k * v - wrap(time * v * (1 + i * 0.6), v)
      const h = 7 + 12 * sin((k + Math.floor(time * (1 + i * 0.6))) * 1.9) + 17 * i
      c.fillStyle = i ? '#112230' : '#0d1b25'
      c.fillRect(x, 102 - h, v + 1, 55 + h)
      for (let m = 0; m < 3; m++) line(c, x + 5 + m * 6, 106 - h, x + 7 + m * 6, 106 - h, '#b8f9ff62')
    }
  }
  for (let k = 0; k < w / 285 + 2; k++) {
    const x = 285 * k - wrap(time * 72, 285)
    line(c, x, 44, x - 8, 147, '#6292a898', 2)
    const bloom = c.createRadialGradient(x, 46, 2, x, 46, 44)
    bloom.addColorStop(0, '#bcf5ff8a')
    bloom.addColorStop(1, '#4aa8ff00')
    ellipse(c, { x, y: 46 }, 44, 44, bloom)
    for (let j = 0; j < 12; j++)
      ellipse(c, { x: x - 12 + (j % 6) * 5, y: 44 + (j % 2) + Math.floor(j / 6) * 4 }, 1.65, 1.5, '#f4ffff')
  }
  for (let i = 0; i < 3; i++) {
    const h = 124 + i * 9
    line(c, 0, h, w, h, i ? '#8beaff55' : '#bceefca1', i ? 1 : 2)
    for (let x = -wrap(time * 214, 88); x < w + 10; x += 88) line(c, x, h, x - 5, h + 19, '#6eaaba6e', 2)
  }
  for (let i = 0; i < 100; i++) {
    const h = 144 + ((i * 39.85) % 100)
    const x = wrap(i * 223 - time * (2.5 * h - 16), w + 100)
    line(c, x - 45 - (i % 41), h, x, h, i % 4 ? '#c3e0ef25' : accent + '36', i % 3 ? 0.8 : 1.5)
  }
  if (sweep > 0) {
    const x = (1 - sweep) * (w + 300) - 150
    c.fillStyle = gradient(c, x - 150, 0, x + 55, 70, accent + '00', accent + '35', accent + '00')
    c.fillRect(x - 250, 0, 350, 244)
    line(c, x - 53, 142, x - 130, 244, accent + '95', 2)
  }
}

export function drawRace(
  c: Pen,
  width: number,
  height: number,
  t: number,
  stride: number,
  flash: number,
  tips: Tips,
) {
  const w = (244 * width) / height
  c.save()
  c.scale(height / 244, height / 244)
  const tone = flash > 1 ? '#ffb656' : ['#75faff', '#cfff6a', '#7ebdff'][(tips.btc ?? 0) % 3]
  stadium(c, w, t, flash > 1 ? flash - 1 : flash, tone)
  const span = min(w, 1010),
    scale = min(1, w / 765)
  for (let i = 0; i < 3; i++) {
    const k = (0.88 + 0.175 * i) * scale
    const x =
      w -
      span * (0.752 - 0.263 * i) +
      span * (0.026 * sin(t * (0.44 + 0.064 * i) + i * 4) + 0.011 * sin(0.83 * t + i))
    const y = 155 + i * 34 + 3 * sin(t * 0.5 + i)
    c.save()
    c.translate(x, y)
    c.scale(k, k)
    ellipse(c, { x: 0, y: 0 }, 100, 4, '#040810a6')
    line(c, -150, 1, 80, 1, coats[i][0] + '38', 1.4)
    runner(c, i, t + i * 1.28, stride + i * 0.36 + 0.081 * sin(t * 0.97 + i * 3))
    c.restore()
  }
  c.restore()
}
