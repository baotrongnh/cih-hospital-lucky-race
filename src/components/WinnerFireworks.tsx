import { useEffect, useRef } from 'react'

type FireworkStyle =
     | 'chrysanthemum'
     | 'golden-willow'
     | 'double-ring'
     | 'crossette'
     | 'palm'
     | 'stardust-burst'
     | 'strobe-crackle'

interface RgbColor {
     r: number
     g: number
     b: number
}

interface Rocket {
     x: number
     y: number
     vx: number
     vy: number
     targetY: number
     color: RgbColor
     style: FireworkStyle
     trail: Array<{ x: number; y: number }>
     sparkTimer: number
}

interface Spark {
     x: number
     y: number
     vx: number
     vy: number
     alpha: number
     age: number
     life: number
     size: number
     colorFrom: RgbColor
     colorTo: RgbColor
     gravity: number
     drag: number
     twinkle: boolean
     flare: boolean
     willow: boolean
     splitAt?: number
     hasSplit?: boolean
     crackleAt?: number
     hasCrackled?: boolean
     trail: Array<{ x: number; y: number }>
     maxTrail: number
}

interface FlashWave {
     x: number
     y: number
     radius: number
     maxRadius: number
     alpha: number
     color: RgbColor
     ringWidth: number
}

interface FoilConfetti {
     x: number
     y: number
     vx: number
     vy: number
     w: number
     h: number
     color: string
     rot: number
     vRot: number
     tilt: number
     vTilt: number
     swayAmp: number
     swayFreq: number
     swayPhase: number
     alpha: number
}

interface EdgeSparkle {
     x: number
     y: number
     vx: number
     vy: number
     age: number
     life: number
     size: number
     color: RgbColor
     rot: number
}

const PALETTES: Array<{ core: RgbColor; mid: RgbColor; tip: RgbColor }> = [
     // Royal Gold -> Amber -> Crimson
     { core: { r: 255, g: 248, b: 190 }, mid: { r: 255, g: 204, b: 42 }, tip: { r: 255, g: 108, b: 36 } },
     // Electric Cyan -> Sky -> Sapphire
     { core: { r: 230, g: 255, b: 255 }, mid: { r: 0, g: 242, b: 255 }, tip: { r: 66, g: 146, b: 255 } },
     // Ruby Rose -> Hot Magenta -> Gold Tip
     { core: { r: 255, g: 230, b: 242 }, mid: { r: 255, g: 56, b: 136 }, tip: { r: 255, g: 210, b: 78 } },
     // Neon Emerald -> Mint -> Gold
     { core: { r: 224, g: 255, b: 238 }, mid: { r: 44, g: 255, b: 152 }, tip: { r: 255, g: 224, b: 72 } },
     // Vivid Violet -> Hot Pink -> Electric Cyan
     { core: { r: 245, g: 228, b: 255 }, mid: { r: 204, g: 82, b: 255 }, tip: { r: 48, g: 238, b: 255 } },
     // Sunset Coral -> Brilliant Gold -> Rose
     { core: { r: 255, g: 246, b: 216 }, mid: { r: 255, g: 120, b: 68 }, tip: { r: 255, g: 64, b: 162 } },
]

const CONFETTI_COLORS = [
     '#ffd84d',
     '#ff4d6d',
     '#2ceeff',
     '#48ff9c',
     '#ff6ef2',
     '#ffffff',
     '#ff9f1c',
]

const randomBetween = (min: number, max: number) => min + Math.random() * (max - min)
const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]

const lerpRgb = (a: RgbColor, b: RgbColor, t: number): RgbColor => {
     const u = Math.max(0, Math.min(1, t))
     return {
          r: Math.round(a.r + (b.r - a.r) * u),
          g: Math.round(a.g + (b.g - a.g) * u),
          b: Math.round(a.b + (b.b - a.b) * u),
     }
}

const drawStarFlare = (
     ctx: CanvasRenderingContext2D,
     x: number,
     y: number,
     armLen: number,
     alpha: number,
     color: RgbColor,
     rotation = 0,
) => {
     if (alpha <= 0.04 || armLen < 2) return
     ctx.save()
     ctx.translate(x, y)
     ctx.rotate(rotation)
     ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.9})`
     ctx.lineWidth = Math.max(1, armLen * 0.14)
     ctx.lineCap = 'round'
     ctx.beginPath()
     ctx.moveTo(-armLen, 0)
     ctx.lineTo(armLen, 0)
     ctx.moveTo(0, -armLen)
     ctx.lineTo(0, armLen)
     ctx.stroke()

     // Diagonal shorter cross glow
     const diag = armLen * 0.55
     ctx.strokeStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha * 0.65})`
     ctx.lineWidth = Math.max(0.8, armLen * 0.1)
     ctx.beginPath()
     ctx.moveTo(-diag, -diag)
     ctx.lineTo(diag, diag)
     ctx.moveTo(-diag, diag)
     ctx.lineTo(diag, -diag)
     ctx.stroke()
     ctx.restore()
}

const drawDiamondStar = (
     ctx: CanvasRenderingContext2D,
     x: number,
     y: number,
     radius: number,
     alpha: number,
     color: RgbColor,
     rotation = 0,
) => {
     if (alpha <= 0.04 || radius < 1.5) return
     const inner = radius * 0.28
     ctx.save()
     ctx.translate(x, y)
     ctx.rotate(rotation)
     ctx.beginPath()
     for (let i = 0; i < 8; i += 1) {
          const r = i % 2 === 0 ? radius : inner
          const a = (i * Math.PI) / 4
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
     }
     ctx.closePath()
     ctx.fillStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha * 0.92})`
     ctx.fill()
     ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.95})`
     ctx.beginPath()
     ctx.arc(0, 0, radius * 0.24, 0, Math.PI * 2)
     ctx.fill()
     ctx.restore()
}

export default function WinnerFireworks({ active }: { active: boolean }) {
     const bgCanvasRef = useRef<HTMLCanvasElement>(null)
     const fgCanvasRef = useRef<HTMLCanvasElement>(null)

     useEffect(() => {
          if (!active) return
          const bgCanvas = bgCanvasRef.current
          const fgCanvas = fgCanvasRef.current
          if (!bgCanvas || !fgCanvas) return
          const bgCtx = bgCanvas.getContext('2d')
          const fgCtx = fgCanvas.getContext('2d')
          if (!bgCtx || !fgCtx) return

          const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          let width = 0
          let height = 0
          let dpr = 1

          const resize = () => {
               const rect = bgCanvas.parentElement?.getBoundingClientRect()
               width = Math.max(1, Math.round(rect?.width ?? window.innerWidth))
               height = Math.max(1, Math.round(rect?.height ?? window.innerHeight))
               dpr = Math.min(2, window.devicePixelRatio || 1)
               for (const [canvas, ctx] of [[bgCanvas, bgCtx], [fgCanvas, fgCtx]] as const) {
                    canvas.width = Math.round(width * dpr)
                    canvas.height = Math.round(height * dpr)
                    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
               }
          }

          resize()
          window.addEventListener('resize', resize)

          const rockets: Rocket[] = []
          const sparks: Spark[] = []
          const flashes: FlashWave[] = []
          const confetti: FoilConfetti[] = []
          const edgeSparkles: EdgeSparkle[] = []
          const timers: number[] = []

          const MAX_SPARKS = 1400

          const pushSpark = (spark: Spark) => {
               if (sparks.length >= MAX_SPARKS) {
                    sparks.shift()
               }
               sparks.push(spark)
          }

          const spawnEdgeBurst = (x: number, y: number, color: RgbColor, count = 14) => {
               for (let i = 0; i < count; i += 1) {
                    const angle = Math.random() * Math.PI * 2
                    const speed = randomBetween(1.4, 5.2)
                    edgeSparkles.push({
                         x,
                         y,
                         vx: Math.cos(angle) * speed,
                         vy: Math.sin(angle) * speed - 0.5,
                         age: 0,
                         life: randomBetween(0.55, 1.05),
                         size: randomBetween(5, 11),
                         color,
                         rot: Math.random() * Math.PI,
                    })
               }
          }

          const spawnConfettiShower = (count: number, burstFromTop = false) => {
               for (let i = 0; i < count; i += 1) {
                    // Frame around the edges & top so center winner text remains super legible
                    const sideRoll = Math.random()
                    const x = sideRoll < 0.35
                         ? randomBetween(width * 0.02, width * 0.24)
                         : sideRoll < 0.7
                              ? randomBetween(width * 0.76, width * 0.98)
                              : randomBetween(width * 0.12, width * 0.88)
                    confetti.push({
                         x,
                         y: burstFromTop ? randomBetween(-140, -10) : randomBetween(-40, height * 0.35),
                         vx: randomBetween(-1.4, 1.4),
                         vy: randomBetween(1.8, 4.4),
                         w: randomBetween(7, 13),
                         h: randomBetween(4, 8),
                         color: pick(CONFETTI_COLORS),
                         rot: Math.random() * Math.PI * 2,
                         vRot: randomBetween(-0.14, 0.14),
                         tilt: Math.random() * Math.PI * 2,
                         vTilt: randomBetween(0.08, 0.22),
                         swayAmp: randomBetween(0.6, 1.8),
                         swayFreq: randomBetween(1.5, 3.2),
                         swayPhase: Math.random() * Math.PI * 2,
                         alpha: randomBetween(0.78, 0.98),
                    })
               }
          }

          const explode = (x: number, y: number, style: FireworkStyle, forcedPalette?: typeof PALETTES[number]) => {
               const pal = forcedPalette ?? pick(PALETTES)
               const isBig = style === 'golden-willow' || style === 'chrysanthemum' || style === 'palm'

               // Radiant atmospheric sky flash + expanding shockwave ring
               flashes.push({
                    x,
                    y,
                    radius: 16,
                    maxRadius: isBig ? 260 : 210,
                    alpha: 0.95,
                    color: pal.mid,
                    ringWidth: isBig ? 4.5 : 3.2,
               })

               // Mirror a few sparkling star-glints onto the foreground edge canvas if near margins
               if (x < width * 0.22 || x > width * 0.78 || y < height * 0.16) {
                    spawnEdgeBurst(x, y, pal.mid, 10)
               }

               if (style === 'golden-willow') {
                    const goldCore = { r: 255, g: 252, b: 220 }
                    const goldMid = { r: 255, g: 212, b: 74 }
                    const goldTip = { r: 255, g: 132, b: 36 }
                    const count = 115
                    for (let i = 0; i < count; i += 1) {
                         const angle = (Math.PI * 2 * i) / count + randomBetween(-0.08, 0.08)
                         const speed = randomBetween(2.0, 8.8)
                         pushSpark({
                              x,
                              y,
                              vx: Math.cos(angle) * speed,
                              vy: Math.sin(angle) * speed - 1.2,
                              alpha: 1,
                              age: 0,
                              life: randomBetween(1.65, 2.45),
                              size: randomBetween(2.2, 3.8),
                              colorFrom: i % 3 === 0 ? goldCore : goldMid,
                              colorTo: goldTip,
                              gravity: 0.095,
                              drag: 0.964,
                              twinkle: true,
                              flare: i % 7 === 0,
                              willow: true,
                              trail: [],
                              maxTrail: 18,
                         })
                    }
                    return
               }

               if (style === 'double-ring') {
                    const outerCount = 68
                    const baseSpeed = randomBetween(5.4, 7.8)
                    const tiltY = randomBetween(0.68, 0.95)
                    const rot = randomBetween(-0.35, 0.35)
                    const cosR = Math.cos(rot)
                    const sinR = Math.sin(rot)
                    for (let i = 0; i < outerCount; i += 1) {
                         const angle = (Math.PI * 2 * i) / outerCount
                         const lx = Math.cos(angle) * baseSpeed
                         const ly = Math.sin(angle) * baseSpeed * tiltY
                         pushSpark({
                              x,
                              y,
                              vx: lx * cosR - ly * sinR,
                              vy: lx * sinR + ly * cosR,
                              alpha: 1,
                              age: 0,
                              life: randomBetween(1.15, 1.55),
                              size: randomBetween(2.8, 4.2),
                              colorFrom: i % 2 === 0 ? pal.core : pal.mid,
                              colorTo: pal.tip,
                              gravity: 0.045,
                              drag: 0.968,
                              twinkle: true,
                              flare: i % 4 === 0,
                              willow: false,
                              trail: [],
                              maxTrail: 12,
                         })
                    }
                    // Contrasting inner ring + bright star core
                    const innerPal = pick(PALETTES)
                    const innerCount = 42
                    const innerSpeed = baseSpeed * 0.56
                    for (let i = 0; i < innerCount; i += 1) {
                         const angle = (Math.PI * 2 * i) / innerCount
                         const lx = Math.cos(angle) * innerSpeed
                         const ly = Math.sin(angle) * innerSpeed * tiltY
                         pushSpark({
                              x,
                              y,
                              vx: lx * cosR - ly * sinR,
                              vy: lx * sinR + ly * cosR,
                              alpha: 1,
                              age: 0,
                              life: randomBetween(1.0, 1.38),
                              size: randomBetween(2.6, 3.8),
                              colorFrom: innerPal.core,
                              colorTo: innerPal.mid,
                              gravity: 0.042,
                              drag: 0.966,
                              twinkle: true,
                              flare: i % 5 === 0,
                              willow: false,
                              trail: [],
                              maxTrail: 10,
                         })
                    }
                    return
               }

               if (style === 'crossette') {
                    // Launches 18 bright shells that split mid-air into mini starbursts!
                    const shells = 18
                    for (let i = 0; i < shells; i += 1) {
                         const angle = (Math.PI * 2 * i) / shells + randomBetween(-0.08, 0.08)
                         const speed = randomBetween(5.2, 7.6)
                         pushSpark({
                              x,
                              y,
                              vx: Math.cos(angle) * speed,
                              vy: Math.sin(angle) * speed,
                              alpha: 1,
                              age: 0,
                              life: 0.85,
                              size: 4.2,
                              colorFrom: pal.core,
                              colorTo: pal.mid,
                              gravity: 0.055,
                              drag: 0.972,
                              twinkle: false,
                              flare: true,
                              willow: false,
                              splitAt: randomBetween(0.36, 0.52),
                              hasSplit: false,
                              trail: [],
                              maxTrail: 14,
                         })
                    }
                    return
               }

               if (style === 'palm') {
                    // Thick blazing palm fronds arcing outward with bright comet tips
                    const arms = 11
                    for (let a = 0; a < arms; a += 1) {
                         const baseAngle = (Math.PI * 2 * a) / arms + randomBetween(-0.1, 0.1)
                         for (let layer = 0; layer < 5; layer += 1) {
                              const speed = randomBetween(4.2, 9.2) * (0.62 + layer * 0.11)
                              const spread = randomBetween(-0.07, 0.07)
                              pushSpark({
                                   x,
                                   y,
                                   vx: Math.cos(baseAngle + spread) * speed,
                                   vy: Math.sin(baseAngle + spread) * speed - 0.8,
                                   alpha: 1,
                                   age: 0,
                                   life: randomBetween(1.3, 1.9),
                                   size: layer === 4 ? 4.4 : randomBetween(2.4, 3.6),
                                   colorFrom: pal.core,
                                   colorTo: pal.tip,
                                   gravity: 0.088,
                                   drag: 0.964,
                                   twinkle: true,
                                   flare: layer === 4,
                                   willow: true,
                                   trail: [],
                                   maxTrail: 16,
                              })
                         }
                    }
                    return
               }

               if (style === 'stardust-burst') {
                    // 5-pointed star geometry burst + glittering shimmer cloud
                    const points = 5
                    const samplesPerEdge = 16
                    const outerR = randomBetween(6.8, 8.6)
                    const innerR = outerR * 0.42
                    const rotOffset = Math.random() * Math.PI * 2
                    for (let p = 0; p < points * 2; p += 1) {
                         const a0 = rotOffset + (p * Math.PI) / points
                         const a1 = rotOffset + ((p + 1) * Math.PI) / points
                         const r0 = p % 2 === 0 ? outerR : innerR
                         const r1 = p % 2 === 0 ? innerR : outerR
                         const x0 = Math.cos(a0) * r0
                         const y0 = Math.sin(a0) * r0
                         const x1 = Math.cos(a1) * r1
                         const y1 = Math.sin(a1) * r1
                         for (let s = 0; s < samplesPerEdge; s += 1) {
                              const u = s / samplesPerEdge
                              pushSpark({
                                   x,
                                   y,
                                   vx: x0 + (x1 - x0) * u,
                                   vy: y0 + (y1 - y0) * u,
                                   alpha: 1,
                                   age: 0,
                                   life: randomBetween(1.15, 1.55),
                                   size: s === 0 ? 4.0 : 2.6,
                                   colorFrom: pal.core,
                                   colorTo: pal.mid,
                                   gravity: 0.042,
                                   drag: 0.965,
                                   twinkle: true,
                                   flare: s === 0,
                                   willow: false,
                                   trail: [],
                                   maxTrail: 10,
                              })
                         }
                    }
                    return
               }

               if (style === 'strobe-crackle') {
                    const count = 82
                    for (let i = 0; i < count; i += 1) {
                         const angle = Math.random() * Math.PI * 2
                         const speed = randomBetween(2.4, 8.6)
                         pushSpark({
                              x,
                              y,
                              vx: Math.cos(angle) * speed,
                              vy: Math.sin(angle) * speed,
                              alpha: 1,
                              age: 0,
                              life: randomBetween(0.95, 1.55),
                              size: randomBetween(2.6, 4.1),
                              colorFrom: i % 2 === 0 ? pal.core : pal.mid,
                              colorTo: pal.tip,
                              gravity: 0.068,
                              drag: 0.965,
                              twinkle: true,
                              flare: i % 5 === 0,
                              willow: false,
                              crackleAt: randomBetween(0.55, 0.85),
                              hasCrackled: false,
                              trail: [],
                              maxTrail: 10,
                         })
                    }
                    return
               }

               // Default: Lush multi-shell radiant chrysanthemum sphere (2 layered concentric shells)
               const outerCount = 96
               for (let i = 0; i < outerCount; i += 1) {
                    const angle = (Math.PI * 2 * i) / outerCount + randomBetween(-0.06, 0.06)
                    const speed = randomBetween(4.2, 9.0)
                    pushSpark({
                         x,
                         y,
                         vx: Math.cos(angle) * speed,
                         vy: Math.sin(angle) * speed,
                         alpha: 1,
                         age: 0,
                         life: randomBetween(1.2, 1.75),
                         size: randomBetween(2.4, 4.0),
                         colorFrom: pal.core,
                         colorTo: i % 2 === 0 ? pal.mid : pal.tip,
                         gravity: 0.062,
                         drag: 0.968,
                         twinkle: true,
                         flare: i % 8 === 0,
                         willow: false,
                         trail: [],
                         maxTrail: 13,
                    })
               }
               const innerPal = pick(PALETTES)
               const innerCount = 44
               for (let i = 0; i < innerCount; i += 1) {
                    const angle = (Math.PI * 2 * i) / innerCount
                    const speed = randomBetween(1.8, 4.2)
                    pushSpark({
                         x,
                         y,
                         vx: Math.cos(angle) * speed,
                         vy: Math.sin(angle) * speed,
                         alpha: 1,
                         age: 0,
                         life: randomBetween(0.95, 1.35),
                         size: randomBetween(2.0, 3.2),
                         colorFrom: innerPal.core,
                         colorTo: innerPal.mid,
                         gravity: 0.05,
                         drag: 0.965,
                         twinkle: true,
                         flare: i % 6 === 0,
                         willow: false,
                         trail: [],
                         maxTrail: 9,
                    })
               }
          }

          const getBurstPosition = (zone?: 'left' | 'right' | 'top-left' | 'top-right' | 'top') => {
               if (zone === 'left') return { x: randomBetween(width * 0.05, width * 0.19), y: randomBetween(height * 0.12, height * 0.62) }
               if (zone === 'right') return { x: randomBetween(width * 0.81, width * 0.95), y: randomBetween(height * 0.12, height * 0.62) }
               if (zone === 'top-left') return { x: randomBetween(width * 0.08, width * 0.25), y: randomBetween(height * 0.06, height * 0.22) }
               if (zone === 'top-right') return { x: randomBetween(width * 0.75, width * 0.92), y: randomBetween(height * 0.06, height * 0.22) }
               if (zone === 'top') return { x: randomBetween(width * 0.18, width * 0.82), y: randomBetween(height * 0.05, height * 0.13) }
               const roll = Math.random()
               if (roll < 0.42) return { x: randomBetween(width * 0.05, width * 0.18), y: randomBetween(height * 0.12, height * 0.64) }
               if (roll < 0.84) return { x: randomBetween(width * 0.82, width * 0.95), y: randomBetween(height * 0.12, height * 0.64) }
               return { x: randomBetween(width * 0.18, width * 0.82), y: randomBetween(height * 0.05, height * 0.13) }
          }

          const launchRocket = (zone?: 'left' | 'right' | 'top-left' | 'top-right' | 'top') => {
               const target = getBurstPosition(zone)
               const styles: FireworkStyle[] = [
                    'chrysanthemum',
                    'golden-willow',
                    'double-ring',
                    'crossette',
                    'palm',
                    'stardust-burst',
                    'strobe-crackle',
               ]
               const pal = pick(PALETTES)
               const startX = target.x + randomBetween(-36, 36)
               const travelY = Math.max(130, height + 16 - target.y)
               const initialVy = -Math.sqrt(2 * 0.3 * travelY) * randomBetween(0.98, 1.04)

               rockets.push({
                    x: startX,
                    y: height + 16,
                    vx: (target.x - startX) / 40,
                    vy: initialVy,
                    targetY: target.y,
                    color: pal.mid,
                    style: pick(styles),
                    trail: [],
                    sparkTimer: 0,
               })
          }

          // Synchronized Grand Opening Salute!
          explode(width * 0.11, height * 0.24, 'chrysanthemum', PALETTES[0])
          explode(width * 0.89, height * 0.24, 'double-ring', PALETTES[1])
          explode(width * 0.13, height * 0.62, 'golden-willow', PALETTES[0])
          explode(width * 0.87, height * 0.62, 'stardust-burst', PALETTES[2])
          spawnConfettiShower(reduceMotion ? 32 : 76, false)

          if (!reduceMotion) {
               timers.push(window.setTimeout(() => explode(width * 0.5, height * 0.09, 'palm', PALETTES[0]), 140))
               timers.push(window.setTimeout(() => explode(width * 0.16, height * 0.42, 'crossette', PALETTES[4]), 280))
               timers.push(window.setTimeout(() => explode(width * 0.84, height * 0.42, 'strobe-crackle', PALETTES[3]), 340))
               timers.push(window.setTimeout(() => launchRocket('left'), 420))
               timers.push(window.setTimeout(() => launchRocket('right'), 480))
               timers.push(window.setTimeout(() => launchRocket('top'), 620))
          }

          let nextLaunchIn = 0.28
          let fountainCooldown = 0
          let confettiCooldown = 0
          let lastTime = performance.now()
          let rafId = 0

          const frame = (now: number) => {
               const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
               lastTime = now
               const step = dt * 60

               bgCtx.clearRect(0, 0, width, height)
               fgCtx.clearRect(0, 0, width, height)
               bgCtx.globalCompositeOperation = 'lighter'

               if (!reduceMotion) {
                    // Energetic paired firework launches
                    nextLaunchIn -= dt
                    if (nextLaunchIn <= 0) {
                         const pairMode = Math.random()
                         if (pairMode < 0.45) {
                              launchRocket('left')
                              launchRocket('right')
                         } else if (pairMode < 0.72) {
                              launchRocket('top-left')
                              launchRocket('top-right')
                         } else {
                              launchRocket()
                              if (Math.random() < 0.65) launchRocket('top')
                         }
                         nextLaunchIn = randomBetween(0.32, 0.64)
                    }

                    // Continuous twin golden-multicolor stage fountains from bottom-left & bottom-right corners
                    fountainCooldown -= dt
                    if (fountainCooldown <= 0) {
                         fountainCooldown = 0.045
                         const fountainSides = [
                              { x: width * 0.04, vxBase: 2.2 },
                              { x: width * 0.96, vxBase: -2.2 },
                         ]
                         for (const side of fountainSides) {
                              const pal = Math.random() < 0.65 ? PALETTES[0] : pick(PALETTES)
                              pushSpark({
                                   x: side.x + randomBetween(-8, 8),
                                   y: height - 4,
                                   vx: side.vxBase + randomBetween(-1.5, 1.5),
                                   vy: -randomBetween(9.5, 14.5),
                                   alpha: 0.95,
                                   age: 0,
                                   life: randomBetween(0.85, 1.35),
                                   size: randomBetween(2.0, 3.2),
                                   colorFrom: pal.core,
                                   colorTo: pal.mid,
                                   gravity: 0.22,
                                   drag: 0.988,
                                   twinkle: true,
                                   flare: Math.random() < 0.14,
                                   willow: true,
                                   trail: [],
                                   maxTrail: 10,
                              })
                         }
                    }

                    // Gentle continuous foil confetti replenishment
                    confettiCooldown -= dt
                    if (confettiCooldown <= 0 && confetti.length < 95) {
                         spawnConfettiShower(8, true)
                         confettiCooldown = 0.55
                    }
               }

               // 1. Detonation Flash Blooms & Shockwave Light Rings
               for (let i = flashes.length - 1; i >= 0; i -= 1) {
                    const f = flashes[i]
                    f.radius += (f.maxRadius - f.radius) * Math.min(1, 0.14 * step)
                    f.alpha -= 0.028 * step
                    if (f.alpha <= 0.01) {
                         flashes.splice(i, 1)
                         continue
                    }

                    const grad = bgCtx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius)
                    grad.addColorStop(0, `rgba(255, 252, 232, ${f.alpha * 0.78})`)
                    grad.addColorStop(0.28, `rgba(${f.color.r}, ${f.color.g}, ${f.color.b}, ${f.alpha * 0.48})`)
                    grad.addColorStop(0.65, `rgba(${f.color.r}, ${f.color.g}, ${f.color.b}, ${f.alpha * 0.14})`)
                    grad.addColorStop(1, 'rgba(0,0,0,0)')
                    bgCtx.fillStyle = grad
                    bgCtx.beginPath()
                    bgCtx.arc(f.x, f.y, f.radius, 0, Math.PI * 2)
                    bgCtx.fill()

                    // Delicate expanding luminous shockwave ring
                    bgCtx.strokeStyle = `rgba(${f.color.r}, ${f.color.g}, ${f.color.b}, ${f.alpha * 0.34})`
                    bgCtx.lineWidth = f.ringWidth * f.alpha
                    bgCtx.beginPath()
                    bgCtx.arc(f.x, f.y, f.radius * 0.68, 0, Math.PI * 2)
                    bgCtx.stroke()
               }

               // 2. Rising Rockets with Golden Spark Tails
               for (let i = rockets.length - 1; i >= 0; i -= 1) {
                    const r = rockets[i]
                    r.trail.push({ x: r.x, y: r.y })
                    if (r.trail.length > 14) r.trail.shift()

                    r.x += r.vx * step
                    r.y += r.vy * step
                    r.vy += 0.3 * step

                    // Emit tiny trailing golden embers as rocket climbs
                    r.sparkTimer -= dt
                    if (r.sparkTimer <= 0) {
                         r.sparkTimer = 0.032
                         pushSpark({
                              x: r.x,
                              y: r.y,
                              vx: randomBetween(-0.7, 0.7),
                              vy: randomBetween(0.4, 1.5),
                              alpha: 0.75,
                              age: 0,
                              life: 0.34,
                              size: 1.6,
                              colorFrom: { r: 255, g: 245, b: 190 },
                              colorTo: { r: 255, g: 168, b: 56 },
                              gravity: 0.08,
                              drag: 0.96,
                              twinkle: false,
                              flare: false,
                              willow: false,
                              trail: [],
                              maxTrail: 3,
                         })
                    }

                    // Tapered rocket streak
                    for (let t = 1; t < r.trail.length; t += 1) {
                         const u = t / r.trail.length
                         bgCtx.strokeStyle = `rgba(255, 236, 170, ${u * 0.85})`
                         bgCtx.lineWidth = 1.2 + u * 2.6
                         bgCtx.lineCap = 'round'
                         bgCtx.beginPath()
                         bgCtx.moveTo(r.trail[t - 1].x, r.trail[t - 1].y)
                         bgCtx.lineTo(r.trail[t].x, r.trail[t].y)
                         bgCtx.stroke()
                    }

                    // Glowing rocket head + star flare
                    bgCtx.fillStyle = '#ffffff'
                    bgCtx.beginPath()
                    bgCtx.arc(r.x, r.y, 3.8, 0, Math.PI * 2)
                    bgCtx.fill()
                    drawStarFlare(bgCtx, r.x, r.y, 9, 0.8, r.color)

                    if (r.y <= r.targetY || r.vy >= -0.6) {
                         explode(r.x, r.y, r.style)
                         rockets.splice(i, 1)
                    }
               }

               // 3. Radiant Pyrotechnic Sparks (color-shifting + tapered comet tails + secondary splits + star flares)
               for (let i = sparks.length - 1; i >= 0; i -= 1) {
                    const s = sparks[i]
                    s.age += dt
                    const progress = s.age / s.life
                    if (progress >= 1 || s.y > height + 60) {
                         sparks.splice(i, 1)
                         continue
                    }

                    // Crossette secondary mid-air burst!
                    if (s.splitAt && !s.hasSplit && progress >= s.splitAt) {
                         s.hasSplit = true
                         const subCount = 10
                         for (let k = 0; k < subCount; k += 1) {
                              const ang = (Math.PI * 2 * k) / subCount + randomBetween(-0.15, 0.15)
                              const spd = randomBetween(2.2, 4.4)
                              pushSpark({
                                   x: s.x,
                                   y: s.y,
                                   vx: Math.cos(ang) * spd,
                                   vy: Math.sin(ang) * spd,
                                   alpha: 1,
                                   age: 0,
                                   life: randomBetween(0.55, 0.9),
                                   size: randomBetween(2.0, 3.1),
                                   colorFrom: { r: 255, g: 255, b: 255 },
                                   colorTo: s.colorTo,
                                   gravity: 0.065,
                                   drag: 0.955,
                                   twinkle: true,
                                   flare: k % 3 === 0,
                                   willow: false,
                                   trail: [],
                                   maxTrail: 7,
                              })
                         }
                         sparks.splice(i, 1)
                         continue
                    }

                    // Strobe crackle tip micro-pops!
                    if (s.crackleAt && !s.hasCrackled && progress >= s.crackleAt) {
                         s.hasCrackled = true
                         for (let k = 0; k < 4; k += 1) {
                              const ang = Math.random() * Math.PI * 2
                              const spd = randomBetween(1.4, 3.4)
                              pushSpark({
                                   x: s.x,
                                   y: s.y,
                                   vx: Math.cos(ang) * spd,
                                   vy: Math.sin(ang) * spd,
                                   alpha: 1,
                                   age: 0,
                                   life: randomBetween(0.22, 0.42),
                                   size: randomBetween(1.8, 2.8),
                                   colorFrom: { r: 255, g: 255, b: 255 },
                                   colorTo: { r: 255, g: 224, b: 112 },
                                   gravity: 0.04,
                                   drag: 0.94,
                                   twinkle: true,
                                   flare: true,
                                   willow: false,
                                   trail: [],
                                   maxTrail: 4,
                              })
                         }
                    }

                    s.trail.push({ x: s.x, y: s.y })
                    if (s.trail.length > s.maxTrail) s.trail.shift()

                    const damp = Math.pow(s.drag, step)
                    s.vx *= damp
                    s.vy *= damp
                    s.vy += s.gravity * step
                    s.x += s.vx * step
                    s.y += s.vy * step

                    const fadeOut = Math.pow(1 - progress, s.willow ? 1.15 : 1.35)
                    const flicker = s.twinkle && Math.random() < 0.34 ? randomBetween(0.45, 1.15) : 1
                    const alpha = Math.min(1, s.alpha * fadeOut * flicker)
                    const col = lerpRgb(s.colorFrom, s.colorTo, Math.pow(progress, 0.85))

                    // Tapered silky photographic tail
                    const trailLen = s.trail.length
                    if (trailLen > 1) {
                         const stride = trailLen > 10 ? 2 : 1
                         for (let t = stride; t < trailLen; t += stride) {
                              const u = t / trailLen
                              const prevIdx = Math.max(0, t - stride)
                              bgCtx.strokeStyle = `rgba(${col.r}, ${col.g}, ${col.b}, ${alpha * u * (s.willow ? 0.82 : 0.68)})`
                              bgCtx.lineWidth = Math.max(0.7, s.size * u * (s.willow ? 1.05 : 0.92))
                              bgCtx.lineCap = 'round'
                              bgCtx.beginPath()
                              bgCtx.moveTo(s.trail[prevIdx].x, s.trail[prevIdx].y)
                              bgCtx.lineTo(s.trail[t].x, s.trail[t].y)
                              bgCtx.stroke()
                         }
                    }

                    // Soft luminous outer halo
                    bgCtx.fillStyle = `rgba(${col.r}, ${col.g}, ${col.b}, ${alpha * 0.32})`
                    bgCtx.beginPath()
                    bgCtx.arc(s.x, s.y, s.size * 2.5, 0, Math.PI * 2)
                    bgCtx.fill()

                    // Vivid saturated spark core
                    bgCtx.fillStyle = `rgba(${col.r}, ${col.g}, ${col.b}, ${alpha})`
                    bgCtx.beginPath()
                    bgCtx.arc(s.x, s.y, s.size, 0, Math.PI * 2)
                    bgCtx.fill()

                    // White-hot diamond center
                    bgCtx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.95})`
                    bgCtx.beginPath()
                    bgCtx.arc(s.x, s.y, s.size * 0.48, 0, Math.PI * 2)
                    bgCtx.fill()

                    // Crisp 4-point starburst flare on prominent sparks
                    if (s.flare && alpha > 0.35) {
                         drawStarFlare(bgCtx, s.x, s.y, s.size * 3.4 * alpha, alpha * 0.85, col, progress * 1.4)
                    }
               }

               // 4. Foreground Celebration Foil Confetti & Edge Star-Glints (non-obstructing z-index 3)
               for (let i = confetti.length - 1; i >= 0; i -= 1) {
                    const c = confetti[i]
                    c.swayPhase += c.swayFreq * dt
                    c.x += (c.vx + Math.sin(c.swayPhase) * c.swayAmp) * step
                    c.y += c.vy * step
                    c.rot += c.vRot * step
                    c.tilt += c.vTilt * step

                    if (c.y > height + 30) {
                         confetti.splice(i, 1)
                         continue
                    }

                    // Keep center card text crystal clear by fading confetti softly if drifting over center box
                    const inCenterX = c.x > width * 0.24 && c.x < width * 0.76
                    const inCenterY = c.y > height * 0.16 && c.y < height * 0.84
                    const alphaScale = inCenterX && inCenterY ? 0.28 : 1

                    fgCtx.save()
                    fgCtx.translate(c.x, c.y)
                    fgCtx.rotate(c.rot)
                    const flutter = Math.cos(c.tilt)
                    fgCtx.scale(1, Math.max(0.18, Math.abs(flutter)))
                    fgCtx.globalAlpha = c.alpha * alphaScale
                    fgCtx.fillStyle = c.color
                    fgCtx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h)
                    // Metallic foil glint flash
                    if (Math.abs(flutter) > 0.82) {
                         fgCtx.fillStyle = 'rgba(255, 255, 255, 0.55)'
                         fgCtx.fillRect(-c.w / 2, -c.h / 2, c.w * 0.45, c.h)
                    }
                    fgCtx.restore()
               }

               fgCtx.globalCompositeOperation = 'lighter'
               for (let i = edgeSparkles.length - 1; i >= 0; i -= 1) {
                    const sp = edgeSparkles[i]
                    sp.age += dt
                    const p = sp.age / sp.life
                    if (p >= 1) {
                         edgeSparkles.splice(i, 1)
                         continue
                    }
                    sp.vx *= Math.pow(0.95, step)
                    sp.vy = sp.vy * Math.pow(0.95, step) + 0.04 * step
                    sp.x += sp.vx * step
                    sp.y += sp.vy * step
                    const inCard = sp.x > width * 0.12 && sp.x < width * 0.88 && sp.y > height * 0.12 && sp.y < height * 0.88
                    if (inCard) continue
                    const a = Math.sin(p * Math.PI)
                    drawDiamondStar(fgCtx, sp.x, sp.y, sp.size * (0.65 + 0.45 * a), a * 0.95, sp.color, sp.rot + p * 0.9)
               }
               fgCtx.globalCompositeOperation = 'source-over'
               bgCtx.globalCompositeOperation = 'source-over'

               rafId = window.requestAnimationFrame(frame)
          }

          rafId = window.requestAnimationFrame(frame)

          return () => {
               timers.forEach((id) => window.clearTimeout(id))
               window.cancelAnimationFrame(rafId)
               window.removeEventListener('resize', resize)
          }
     }, [active])

     if (!active) return null

     return (
          <>
               <canvas ref={bgCanvasRef} className="winner-fireworks-canvas" aria-hidden="true" />
               <canvas ref={fgCanvasRef} className="winner-fireworks-foreground" aria-hidden="true" />
          </>
     )
}
