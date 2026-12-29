import { useEffect, useRef } from 'react'

interface Rocket {
     x: number
     y: number
     vx: number
     vy: number
     targetY: number
     color: string
     style: FireworkStyle
     trail: Array<{ x: number; y: number }>
}

interface Spark {
     x: number
     y: number
     vx: number
     vy: number
     alpha: number
     decay: number
     size: number
     color: string
     gravity: number
     drag: number
     twinkle: boolean
     willow: boolean
     trail: Array<{ x: number; y: number }>
}

interface Flash {
     x: number
     y: number
     radius: number
     alpha: number
     color: string
}

type FireworkStyle = 'chrysanthemum' | 'willow' | 'ring' | 'double-ring' | 'crackle'

const PALETTES: string[][] = [
     ['#ffd84d', '#fff4b8', '#ff9f1c'],
     ['#ff4d6d', '#ffb3c1', '#ffe066'],
     ['#38e8ff', '#bdf7ff', '#ffffff'],
     ['#6bffa8', '#d4ffea', '#ffd84d'],
     ['#ff77e9', '#ffd1f7', '#7ce8ff'],
     ['#ffbe3b', '#ff6b6b', '#fff3b0'],
]

const randomBetween = (min: number, max: number) => min + Math.random() * (max - min)
const pick = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)]

const hexToRgb = (hex: string) => {
     const clean = hex.replace('#', '')
     const value = Number.parseInt(clean, 16)
     return `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`
}

export default function WinnerFireworks({ active }: { active: boolean }) {
     const canvasRef = useRef<HTMLCanvasElement>(null)

     useEffect(() => {
          if (!active) return
          const canvas = canvasRef.current
          if (!canvas) return
          const ctx = canvas.getContext('2d')
          if (!ctx) return

          const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          let width = 0
          let height = 0
          let dpr = 1

          const resize = () => {
               const rect = canvas.parentElement?.getBoundingClientRect()
               width = Math.max(1, Math.round(rect?.width ?? window.innerWidth))
               height = Math.max(1, Math.round(rect?.height ?? window.innerHeight))
               dpr = Math.min(2, window.devicePixelRatio || 1)
               canvas.width = Math.round(width * dpr)
               canvas.height = Math.round(height * dpr)
               ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          }

          resize()
          window.addEventListener('resize', resize)

          const rockets: Rocket[] = []
          const sparks: Spark[] = []
          const flashes: Flash[] = []
          const timers: number[] = []

          const explode = (x: number, y: number, primaryColor: string, style: FireworkStyle) => {
               const palette = pick(PALETTES)
               flashes.push({
                    x,
                    y,
                    radius: style === 'willow' ? 190 : 165,
                    alpha: 0.85,
                    color: primaryColor,
               })

               if (style === 'ring' || style === 'double-ring') {
                    const count = 56
                    const baseSpeed = randomBetween(4.2, 6.4)
                    for (let i = 0; i < count; i += 1) {
                         const angle = (Math.PI * 2 * i) / count
                         const speed = baseSpeed * randomBetween(0.95, 1.05)
                         sparks.push({
                              x,
                              y,
                              vx: Math.cos(angle) * speed,
                              vy: Math.sin(angle) * speed * 0.92,
                              alpha: 1,
                              decay: randomBetween(0.0085, 0.0135),
                              size: randomBetween(2.6, 4),
                              color: i % 3 === 0 ? '#ffffff' : palette[i % palette.length],
                              gravity: 0.048,
                              drag: 0.97,
                              twinkle: true,
                              willow: false,
                              trail: [],
                         })
                    }
                    if (style === 'double-ring') {
                         const innerCount = 34
                         const innerSpeed = baseSpeed * 0.56
                         const innerColor = pick(palette)
                         for (let i = 0; i < innerCount; i += 1) {
                              const angle = (Math.PI * 2 * i) / innerCount
                              sparks.push({
                                   x,
                                   y,
                                   vx: Math.cos(angle) * innerSpeed,
                                   vy: Math.sin(angle) * innerSpeed,
                                   alpha: 1,
                                   decay: randomBetween(0.01, 0.015),
                                   size: randomBetween(2.4, 3.6),
                                   color: innerColor,
                                   gravity: 0.044,
                                   drag: 0.968,
                                   twinkle: true,
                                   willow: false,
                                   trail: [],
                              })
                         }
                    }
                    return
               }

               if (style === 'willow') {
                    const count = 78
                    for (let i = 0; i < count; i += 1) {
                         const angle = Math.random() * Math.PI * 2
                         const speed = randomBetween(1.8, 6.4)
                         sparks.push({
                              x,
                              y,
                              vx: Math.cos(angle) * speed,
                              vy: Math.sin(angle) * speed - 0.8,
                              alpha: 1,
                              decay: randomBetween(0.0055, 0.0095),
                              size: randomBetween(2.2, 3.5),
                              color: i % 4 === 0 ? '#fff9db' : '#ffd85d',
                              gravity: 0.088,
                              drag: 0.962,
                              twinkle: true,
                              willow: true,
                              trail: [],
                         })
                    }
                    return
               }

               if (style === 'crackle') {
                    const count = 68
                    for (let i = 0; i < count; i += 1) {
                         const angle = Math.random() * Math.PI * 2
                         const speed = randomBetween(2.2, 7.2)
                         sparks.push({
                              x,
                              y,
                              vx: Math.cos(angle) * speed,
                              vy: Math.sin(angle) * speed,
                              alpha: 1,
                              decay: randomBetween(0.01, 0.016),
                              size: randomBetween(2.6, 4.2),
                              color: i % 2 === 0 ? '#ffffff' : palette[i % palette.length],
                              gravity: 0.068,
                              drag: 0.965,
                              twinkle: true,
                              willow: false,
                              trail: [],
                         })
                    }
                    return
               }

               // Default: lush radiant chrysanthemum sphere
               const count = 90
               for (let i = 0; i < count; i += 1) {
                    const angle = (Math.PI * 2 * i) / count + randomBetween(-0.07, 0.07)
                    const speed = randomBetween(2, 7.2) * (i % 3 === 0 ? 1 : 0.78)
                    sparks.push({
                         x,
                         y,
                         vx: Math.cos(angle) * speed,
                         vy: Math.sin(angle) * speed,
                         alpha: 1,
                         decay: randomBetween(0.0078, 0.013),
                         size: randomBetween(2.2, 3.8),
                         color: palette[i % palette.length],
                         gravity: 0.062,
                         drag: 0.968,
                         twinkle: Math.random() < 0.5,
                         willow: false,
                         trail: [],
                    })
               }
          }

          const getBurstPosition = (zone?: 'left' | 'right' | 'top') => {
               if (zone === 'left') return { x: randomBetween(width * 0.06, width * 0.17), y: randomBetween(height * 0.12, height * 0.52) }
               if (zone === 'right') return { x: randomBetween(width * 0.83, width * 0.94), y: randomBetween(height * 0.12, height * 0.52) }
               if (zone === 'top') return { x: randomBetween(width * 0.14, width * 0.86), y: randomBetween(height * 0.05, height * 0.14) }
               const roll = Math.random()
               if (roll < 0.44) return { x: randomBetween(width * 0.05, width * 0.16), y: randomBetween(height * 0.14, height * 0.56) }
               if (roll < 0.88) return { x: randomBetween(width * 0.84, width * 0.95), y: randomBetween(height * 0.14, height * 0.56) }
               return { x: randomBetween(width * 0.22, width * 0.78), y: randomBetween(height * 0.05, height * 0.12) }
          }

          const launchRocket = (zone?: 'left' | 'right' | 'top') => {
               const target = getBurstPosition(zone)
               const styles: FireworkStyle[] = ['chrysanthemum', 'willow', 'ring', 'double-ring', 'crackle']
               const palette = pick(PALETTES)
               const startX = target.x + randomBetween(-28, 28)
               const travelY = Math.max(120, height + 16 - target.y)
               const initialVy = -Math.sqrt(2 * 0.28 * travelY) * randomBetween(0.98, 1.04)

               rockets.push({
                    x: startX,
                    y: height + 16,
                    vx: (target.x - startX) / 42,
                    vy: initialVy,
                    targetY: target.y,
                    color: palette[0],
                    style: pick(styles),
                    trail: [],
               })
          }

          // Instant grand opening bursts so fireworks blaze immediately on frame 1!
          explode(width * 0.1, height * 0.28, '#ffd84d', 'chrysanthemum')
          explode(width * 0.9, height * 0.24, '#38e8ff', 'double-ring')
          explode(width * 0.12, height * 0.62, '#ff4d6d', 'willow')

          if (!reduceMotion) {
               timers.push(window.setTimeout(() => explode(width * 0.89, height * 0.56, '#ff77e9', 'chrysanthemum'), 160))
               timers.push(window.setTimeout(() => launchRocket('left'), 220))
               timers.push(window.setTimeout(() => launchRocket('right'), 320))
               timers.push(window.setTimeout(() => explode(width * 0.5, height * 0.08, '#ffd84d', 'ring'), 420))
          }

          let nextLaunchIn = 0.35
          let lastTime = performance.now()
          let rafId = 0

          const frame = (now: number) => {
               const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
               lastTime = now
               const step = dt * 60

               ctx.clearRect(0, 0, width, height)
               ctx.globalCompositeOperation = 'lighter'

               if (!reduceMotion) {
                    nextLaunchIn -= dt
                    if (nextLaunchIn <= 0) {
                         launchRocket()
                         if (Math.random() < 0.6) launchRocket(Math.random() < 0.5 ? 'left' : 'right')
                         nextLaunchIn = randomBetween(0.32, 0.68)
                    }
               }

               // Detonation flash blooms
               for (let i = flashes.length - 1; i >= 0; i -= 1) {
                    const f = flashes[i]
                    f.alpha -= 0.032 * step
                    if (f.alpha <= 0) {
                         flashes.splice(i, 1)
                         continue
                    }
                    const rgb = hexToRgb(f.color)
                    const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius)
                    grad.addColorStop(0, `rgba(255, 250, 224, ${f.alpha * 0.7})`)
                    grad.addColorStop(0.3, `rgba(${rgb}, ${f.alpha * 0.45})`)
                    grad.addColorStop(1, 'rgba(0,0,0,0)')
                    ctx.fillStyle = grad
                    ctx.beginPath()
                    ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2)
                    ctx.fill()
               }

               // Rising rockets
               for (let i = rockets.length - 1; i >= 0; i -= 1) {
                    const r = rockets[i]
                    r.trail.push({ x: r.x, y: r.y })
                    if (r.trail.length > 12) r.trail.shift()

                    r.x += r.vx * step
                    r.y += r.vy * step
                    r.vy += 0.28 * step

                    if (r.trail.length > 1) {
                         ctx.beginPath()
                         ctx.moveTo(r.trail[0].x, r.trail[0].y)
                         for (let t = 1; t < r.trail.length; t += 1) {
                              ctx.lineTo(r.trail[t].x, r.trail[t].y)
                         }
                         ctx.strokeStyle = 'rgba(255, 232, 165, 0.85)'
                         ctx.lineWidth = 3
                         ctx.lineCap = 'round'
                         ctx.stroke()
                    }

                    ctx.fillStyle = '#fff9d6'
                    ctx.beginPath()
                    ctx.arc(r.x, r.y, 3.8, 0, Math.PI * 2)
                    ctx.fill()

                    if (r.y <= r.targetY || r.vy >= -0.6) {
                         explode(r.x, r.y, r.color, r.style)
                         rockets.splice(i, 1)
                    }
               }

               // Glowing sparks with outer halo + bright core
               for (let i = sparks.length - 1; i >= 0; i -= 1) {
                    const s = sparks[i]
                    s.trail.push({ x: s.x, y: s.y })
                    const maxTrail = s.willow ? 13 : 8
                    if (s.trail.length > maxTrail) s.trail.shift()

                    s.vx *= Math.pow(s.drag, step)
                    s.vy *= Math.pow(s.drag, step)
                    s.vy += s.gravity * step
                    s.x += s.vx * step
                    s.y += s.vy * step
                    s.alpha -= s.decay * step

                    if (s.alpha <= 0.02 || s.y > height + 50) {
                         sparks.splice(i, 1)
                         continue
                    }

                    const flicker = s.twinkle && Math.random() < 0.28 ? randomBetween(0.5, 1) : 1
                    const alpha = Math.min(1, s.alpha * flicker)

                    if (s.trail.length > 1) {
                         ctx.beginPath()
                         ctx.moveTo(s.trail[0].x, s.trail[0].y)
                         for (let t = 1; t < s.trail.length; t += 1) {
                              ctx.lineTo(s.trail[t].x, s.trail[t].y)
                         }
                         ctx.strokeStyle = s.color
                         ctx.globalAlpha = alpha * (s.willow ? 0.78 : 0.6)
                         ctx.lineWidth = s.size * 0.95
                         ctx.lineCap = 'round'
                         ctx.stroke()
                    }

                    // Soft halo
                    ctx.globalAlpha = alpha * 0.35
                    ctx.fillStyle = s.color
                    ctx.beginPath()
                    ctx.arc(s.x, s.y, s.size * 2.2, 0, Math.PI * 2)
                    ctx.fill()

                    // Vivid spark body
                    ctx.globalAlpha = alpha
                    ctx.fillStyle = s.color
                    ctx.beginPath()
                    ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2)
                    ctx.fill()

                    // White-hot center
                    ctx.globalAlpha = alpha * 0.9
                    ctx.fillStyle = '#ffffff'
                    ctx.beginPath()
                    ctx.arc(s.x, s.y, s.size * 0.45, 0, Math.PI * 2)
                    ctx.fill()
               }

               ctx.globalAlpha = 1
               ctx.globalCompositeOperation = 'source-over'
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
     return <canvas ref={canvasRef} className="winner-fireworks-canvas" aria-hidden="true" />
}
