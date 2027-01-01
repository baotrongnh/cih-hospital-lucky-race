import Phaser from 'phaser'
import type { RaceEvent } from './raceSimulation'

export interface TrailRunnerInput {
     id: string
     x: number
     y: number
     bounce: number
     velocityRatio: number
     activeEvent: RaceEvent | null
     isOvertaking: boolean
     isMoving: boolean
     isFrozen: boolean
     wobble: number
}

interface TrailSample {
     x: number
     y: number
}

interface RunnerTrailState {
     samples: TrailSample[]
     intensity: number
     tier: 0 | 1 | 2 | 3
     lastTier: 0 | 1 | 2 | 3
     blendGold: number
     sparkCooldown: number
     dustCooldown: number
     lastSampleX: number
     lastSampleY: number
}

interface SonicRing {
     x: number
     y: number
     age: number
     duration: number
     color: number
     coreColor: number
     scaleBias: number
}

interface PooledParticle {
     sprite: Phaser.GameObjects.Image
     active: boolean
     kind: 'spark' | 'dust'
     vx: number
     vy: number
     age: number
     life: number
     startScaleX: number
     startScaleY: number
     endScaleX: number
     endScaleY: number
     startAlpha: number
     drag: number
}

interface TrailPalette {
     outer: number
     mid: number
     core: number
     wisp: number
     spark: number
}

const SPARK_TEXTURE_KEY = 'lucky-race-trail-spark'
const DUST_TEXTURE_KEY = 'lucky-race-trail-dust'

const MAX_HISTORY_SAMPLES = 15
const MAX_SONIC_RINGS = 28
const MAX_PARTICLES = 150
const HIGH_FIELD_TRAIL_CAP = 28

const PALETTE_WIND: TrailPalette = {
     outer: 0x38bdf8,
     mid: 0x8be9ff,
     core: 0xf4fcff,
     wisp: 0xc2f5ff,
     spark: 0x99eeff,
}

const PALETTE_TURBO: TrailPalette = {
     outer: 0x0284c7,
     mid: 0x22e8ff,
     core: 0xffffff,
     wisp: 0x7ef4ff,
     spark: 0x62f6ff,
}

const PALETTE_NITRO: TrailPalette = {
     outer: 0xea580c,
     mid: 0xfbbf24,
     core: 0xfffbeb,
     wisp: 0xffe082,
     spark: 0xffd54f,
}

function lerpColor(colorA: number, colorB: number, t: number): number {
     const u = Phaser.Math.Clamp(t, 0, 1)
     const rA = (colorA >> 16) & 0xff
     const gA = (colorA >> 8) & 0xff
     const bA = colorA & 0xff
     const rB = (colorB >> 16) & 0xff
     const gB = (colorB >> 8) & 0xff
     const bB = colorB & 0xff
     const r = Math.round(rA + (rB - rA) * u)
     const g = Math.round(gA + (gB - gA) * u)
     const b = Math.round(bA + (bB - bA) * u)
     return (r << 16) | (g << 8) | b
}

export class BoostTrailRenderer {
     private readonly scene: Phaser.Scene
     private readonly additiveGraphics: Phaser.GameObjects.Graphics
     private readonly runnerStates = new Map<string, RunnerTrailState>()
     private readonly sonicRings: SonicRing[] = []
     private readonly particles: PooledParticle[] = []
     private clock = 0
     private rngState = 2463534242

     constructor(scene: Phaser.Scene) {
          this.scene = scene
          this.ensureParticleTextures()

          // Single batched ADD-blended graphics layer beneath all runner sprites (depth 4+)
          this.additiveGraphics = scene.add.graphics()
               .setDepth(3.4)
               .setBlendMode(Phaser.BlendModes.ADD)

          // Pre-allocate pooled particle sprites (zero GC churn during races)
          for (let i = 0; i < MAX_PARTICLES; i += 1) {
               const sprite = scene.add.image(-1000, -1000, SPARK_TEXTURE_KEY)
                    .setVisible(false)
                    .setDepth(3.55)
               this.particles.push({
                    sprite,
                    active: false,
                    kind: 'spark',
                    vx: 0,
                    vy: 0,
                    age: 0,
                    life: 1,
                    startScaleX: 1,
                    startScaleY: 1,
                    endScaleX: 1,
                    endScaleY: 1,
                    startAlpha: 1,
                    drag: 0,
               })
          }
     }

     reset() {
          this.runnerStates.clear()
          this.sonicRings.length = 0
          this.additiveGraphics.clear()
          for (const particle of this.particles) {
               particle.active = false
               particle.sprite.setVisible(false)
          }
     }

     destroy() {
          this.additiveGraphics.destroy()
          for (const particle of this.particles) {
               particle.sprite.destroy()
          }
          this.particles.length = 0
          this.runnerStates.clear()
          this.sonicRings.length = 0
     }

     update(runners: readonly TrailRunnerInput[], deltaSeconds: number, frozen: boolean) {
          const dt = Math.min(Math.max(deltaSeconds, 0), 0.05)
          if (!frozen) {
               this.clock += dt
          }

          // Prune stale runner entries if roster changed
          if (this.runnerStates.size > runners.length) {
               const activeIds = new Set(runners.map((r) => r.id))
               for (const id of this.runnerStates.keys()) {
                    if (!activeIds.has(id)) this.runnerStates.delete(id)
               }
          }

          const fieldSize = runners.length
          const isLargeField = fieldSize > 80
          const isMediumField = fieldSize > 24 && !isLargeField

          // Step 1: Update each runner's trail state, history buffer, and ignition triggers
          const visibleCandidates: Array<{ input: TrailRunnerInput; state: RunnerTrailState; priority: number }> = []

          for (const input of runners) {
               let state = this.runnerStates.get(input.id)
               if (!state) {
                    state = {
                         samples: [],
                         intensity: 0,
                         tier: 0,
                         lastTier: 0,
                         blendGold: 0,
                         sparkCooldown: this.nextRand() * 0.06,
                         dustCooldown: this.nextRand() * 0.08,
                         lastSampleX: input.x,
                         lastSampleY: input.y,
                    }
                    this.runnerStates.set(input.id, state)
               }

               const tier = this.resolveBoostTier(input)
               state.tier = tier

               if (!frozen) {
                    const targetIntensity = input.isFrozen || !input.isMoving
                         ? 0
                         : tier === 3
                              ? 1.0
                              : tier === 2
                                   ? 0.88
                                   : tier === 1
                                        ? Phaser.Math.Clamp(0.45 + (input.velocityRatio - 0.86) * 1.4, 0.42, 0.72)
                                        : 0

                    const rate = targetIntensity > state.intensity ? 6.8 : 3.4
                    state.intensity += (targetIntensity - state.intensity) * Math.min(1, dt * rate)
                    if (state.intensity < 0.02 && targetIntensity === 0) {
                         state.intensity = 0
                    }

                    const targetGold = tier === 3 ? 1 : 0
                    state.blendGold += (targetGold - state.blendGold) * Math.min(1, dt * 7.5)

                    // Update smooth curved wake history (avoid baking full bounce jitter into path)
                    const anchorX = input.x - 10
                    const anchorY = input.y + input.bounce * 0.25 - 9

                    if (!input.isMoving || input.isFrozen) {
                         if (state.intensity <= 0.02) {
                              state.samples.length = 0
                         }
                    } else {
                         if (state.samples.length === 0) {
                              state.samples.push({ x: anchorX, y: anchorY })
                              state.lastSampleX = anchorX
                              state.lastSampleY = anchorY
                         } else {
                              const dx = anchorX - state.lastSampleX
                              const dy = anchorY - state.lastSampleY
                              const distSq = dx * dx + dy * dy
                              if (dx < -40) {
                                   // Reset on race restart/rewind
                                   state.samples.length = 0
                                   state.samples.push({ x: anchorX, y: anchorY })
                                   state.lastSampleX = anchorX
                                   state.lastSampleY = anchorY
                              } else if (distSq >= 10) {
                                   state.samples.unshift({ x: anchorX, y: anchorY })
                                   if (state.samples.length > MAX_HISTORY_SAMPLES) {
                                        state.samples.length = MAX_HISTORY_SAMPLES
                                   }
                                   state.lastSampleX = anchorX
                                   state.lastSampleY = anchorY
                              } else {
                                   // Keep head anchored tightly to runner
                                   state.samples[0].x = anchorX
                                   state.samples[0].y = anchorY
                              }
                         }
                    }

                    // Trigger aerodynamic sonic shockwave ring when igniting boost or upgrading to final-sprint
                    if (input.isMoving && !input.isFrozen) {
                         const ignitedTurbo = tier >= 2 && state.lastTier < 2
                         const ignitedNitro = tier === 3 && state.lastTier < 3
                         if (ignitedTurbo || ignitedNitro) {
                              this.spawnSonicRing(
                                   anchorX - 4,
                                   anchorY,
                                   tier === 3 ? 0xffc83d : 0x32eeff,
                                   tier === 3 ? 0xfff8d6 : 0xffffff,
                                   tier === 3 ? 1.2 : 0.95,
                              )
                         }
                    }
                    state.lastTier = tier
               }

               if (state.intensity > 0.03 && state.samples.length >= 2) {
                    const priority = (tier * 1000) + input.x + input.velocityRatio * 120
                    visibleCandidates.push({ input, state, priority })
               }
          }

          // LOD capping for mega-fields (100-400 racers) so 60 FPS & clarity stay rock-solid
          let renderedList = visibleCandidates
          if (isLargeField && visibleCandidates.length > HIGH_FIELD_TRAIL_CAP) {
               visibleCandidates.sort((a, b) => b.priority - a.priority)
               renderedList = visibleCandidates.slice(0, HIGH_FIELD_TRAIL_CAP)
          }

          // Step 2: Emit particles & draw batched trails + sonic rings
          this.additiveGraphics.clear()

          const particleBudgetScale = isLargeField ? 0.35 : isMediumField ? 0.65 : 1.0
          for (const { input, state } of renderedList) {
               const palette = this.resolvePalette(state)
               this.drawRunnerRibbonAndWisps(input, state, palette, isLargeField)

               if (!frozen && input.isMoving && !input.isFrozen && dt > 0) {
                    this.emitRunnerParticles(input, state, palette, dt, particleBudgetScale)
               }
          }

          this.updateAndDrawSonicRings(dt, frozen)
          this.updateParticles(dt, frozen)
     }

     private resolveBoostTier(input: TrailRunnerInput): 0 | 1 | 2 | 3 {
          if (input.isFrozen || !input.isMoving) return 0
          if (input.activeEvent === 'final-sprint') return 3
          if (
               input.activeEvent === 'burst'
               || input.activeEvent === 'overdrive'
               || input.isOvertaking
          ) {
               return 2
          }
          if (input.activeEvent === 'momentum' || input.velocityRatio > 0.88) {
               return 1
          }
          return 0
     }

     private resolvePalette(state: RunnerTrailState): TrailPalette {
          const base = state.tier >= 2 ? PALETTE_TURBO : PALETTE_WIND
          if (state.blendGold <= 0.01) return base
          return {
               outer: lerpColor(base.outer, PALETTE_NITRO.outer, state.blendGold),
               mid: lerpColor(base.mid, PALETTE_NITRO.mid, state.blendGold),
               core: lerpColor(base.core, PALETTE_NITRO.core, state.blendGold),
               wisp: lerpColor(base.wisp, PALETTE_NITRO.wisp, state.blendGold),
               spark: lerpColor(base.spark, PALETTE_NITRO.spark, state.blendGold),
          }
     }

     private drawRunnerRibbonAndWisps(
          input: TrailRunnerInput,
          state: RunnerTrailState,
          palette: TrailPalette,
          simplified: boolean,
     ) {
          const intensity = state.intensity
          const tierScale = state.tier === 3 ? 1.32 : state.tier === 2 ? 1.08 : 0.78
          const desiredLength = (62 + input.velocityRatio * 56) * tierScale * (0.48 + 0.52 * intensity)

          // Build evenly resampled spine along the runner's curved motion history
          const segmentCount = simplified ? 8 : 13
          const spine = this.buildResampledSpine(state.samples, desiredLength, segmentCount)
          if (spine.length < 2) return

          const pulse = 0.9 + Math.sin(this.clock * 18 + input.wobble) * 0.1
          const gfx = this.additiveGraphics

          // Layer 1A: Lush outer atmospheric wake (wide soft aerodynamic bloom)
          this.drawTaperedRibbonStrip(
               gfx,
               spine,
               20.5 * tierScale * intensity,
               palette.outer,
               0.28 * intensity * pulse,
               0,
               0,
               1.15,
               1.15,
          )

          // Layer 1B: Volumetric mid energy stream
          this.drawTaperedRibbonStrip(
               gfx,
               spine,
               11.2 * tierScale * intensity,
               palette.mid,
               0.6 * intensity * pulse,
               0.9 * intensity,
               input.wobble * 0.7,
               1.22,
               1.18,
          )

          // Layer 1C: Luminous inner slipstream core
          this.drawTaperedRibbonStrip(
               gfx,
               spine,
               5.0 * tierScale * intensity,
               palette.core,
               0.88 * intensity * pulse,
               1.5 * intensity,
               input.wobble,
               1.38,
               1.25,
          )

          // Layer 1D: Crisp white specular filament near runner wake
          this.drawTaperedRibbonStrip(
               gfx,
               spine,
               2.1 * tierScale * intensity,
               0xffffff,
               0.95 * intensity * pulse,
               0.8 * intensity,
               input.wobble + 1.1,
               1.75,
               1.5,
          )

          // Layer 2: Subtle integrated needle wind wisps hugging the slipstream
          const wispCount = simplified ? 1 : state.tier >= 2 ? 2 : 1
          for (let w = 0; w < wispCount; w += 1) {
               const side = w === 0 ? -1 : 1
               const yOffset = side * (11.5 * tierScale)
               const travel = ((this.clock * (3.4 + input.velocityRatio * 2.0) + input.wobble + w * 0.47) % 1)
               const startT = travel * 0.34
               const spanT = Math.min(0.96 - startT, 0.44 + 0.14 * tierScale)
               if (spanT > 0.14) {
                    this.drawNeedleWisp(
                         gfx,
                         spine,
                         startT,
                         startT + spanT,
                         yOffset,
                         1.65 * intensity,
                         palette.wisp,
                         0.44 * intensity,
                    )
               }
          }
     }

     private buildResampledSpine(
          samples: readonly TrailSample[],
          maxLength: number,
          segments: number,
     ): TrailSample[] {
          // Compute cumulative arc length along real history
          const head = samples[0]
          const cumulative: number[] = [0]
          let totalArc = 0
          for (let i = 1; i < samples.length; i += 1) {
               const dx = samples[i].x - samples[i - 1].x
               const dy = samples[i].y - samples[i - 1].y
               totalArc += Math.hypot(dx, dy)
               cumulative.push(totalArc)
          }

          // Extrapolate smoothly backward along the tail tangent if runner just started accelerating
          // so the trail still extends cleanly behind the character without freezing short
          const effectiveLength = Math.max(12, maxLength)
          let tailDirX = -1
          let tailDirY = 0
          if (samples.length >= 2) {
               const last = samples[samples.length - 1]
               const prev = samples[samples.length - 2]
               const ddx = last.x - prev.x
               const ddy = last.y - prev.y
               const len = Math.hypot(ddx, ddy)
               if (len > 0.5) {
                    tailDirX = ddx / len
                    tailDirY = ddy / len
               }
          }

          const spine: TrailSample[] = [{ x: head.x, y: head.y }]
          for (let s = 1; s <= segments; s += 1) {
               const targetDist = (effectiveLength * s) / segments
               if (targetDist <= totalArc && totalArc > 0.01) {
                    // Find surrounding segment
                    let idx = 1
                    while (idx < cumulative.length - 1 && cumulative[idx] < targetDist) {
                         idx += 1
                    }
                    const d0 = cumulative[idx - 1]
                    const d1 = cumulative[idx]
                    const localT = d1 > d0 ? (targetDist - d0) / (d1 - d0) : 0
                    const a = samples[idx - 1]
                    const b = samples[idx]
                    spine.push({
                         x: a.x + (b.x - a.x) * localT,
                         y: a.y + (b.y - a.y) * localT,
                    })
               } else {
                    const last = samples[samples.length - 1]
                    const extra = targetDist - totalArc
                    spine.push({
                         x: last.x + tailDirX * extra,
                         y: last.y + tailDirY * extra * 0.45,
                    })
               }
          }
          return spine
     }

     private drawTaperedRibbonStrip(
          gfx: Phaser.GameObjects.Graphics,
          spine: readonly TrailSample[],
          maxHalfWidth: number,
          color: number,
          baseAlpha: number,
          waveAmp: number,
          wavePhase: number,
          widthPower = 1.25,
          alphaPower = 1.2,
     ) {
          const count = spine.length
          if (count < 2 || maxHalfWidth < 0.4 || baseAlpha <= 0.01) return

          // Precompute left/right ribbon edges at every spine vertex
          const topPts: Array<{ x: number; y: number }> = []
          const botPts: Array<{ x: number; y: number }> = []

          for (let i = 0; i < count; i += 1) {
               const t = i / (count - 1)
               const p = spine[i]
               const prev = spine[Math.max(0, i - 1)]
               const next = spine[Math.min(count - 1, i + 1)]
               let tx = next.x - prev.x
               let ty = next.y - prev.y
               const len = Math.hypot(tx, ty) || 1
               tx /= len
               ty /= len
               // Perpendicular normal
               const nx = -ty
               const ny = tx

               // Smooth aerodynamic teardrop envelope: hugs runner at t=0, swells smoothly, tapers to razor 0 at tail
               const headLead = t < 0.14 ? 0.76 + (t / 0.14) * 0.24 : 1
               const tailTaper = Math.pow(Math.max(0, 1 - t), widthPower)
               const halfW = maxHalfWidth * headLead * tailTaper

               const flutter = waveAmp > 0
                    ? Math.sin(t * 7.2 - this.clock * 20 + wavePhase) * waveAmp * t
                    : 0

               const cx = p.x + nx * flutter
               const cy = p.y + ny * flutter
               topPts.push({ x: cx + nx * halfW, y: cy + ny * halfW })
               botPts.push({ x: cx - nx * halfW, y: cy - ny * halfW })
          }

          // Render per-segment quads with smoothly decaying alpha so tail dissolves seamlessly into air
          for (let i = 0; i < count - 1; i += 1) {
               const midT = (i + 0.5) / (count - 1)
               const segAlpha = baseAlpha * Math.pow(Math.max(0, 1 - midT), alphaPower)
               if (segAlpha <= 0.008) continue

               gfx.fillStyle(color, segAlpha)
               gfx.fillPoints([
                    topPts[i],
                    topPts[i + 1],
                    botPts[i + 1],
                    botPts[i],
               ], true)
          }
     }

     private drawNeedleWisp(
          gfx: Phaser.GameObjects.Graphics,
          spine: readonly TrailSample[],
          tStart: number,
          tEnd: number,
          yOffset: number,
          maxHalfWidth: number,
          color: number,
          alpha: number,
     ) {
          const steps = 4
          const topPts: Array<{ x: number; y: number }> = []
          const botPts: Array<{ x: number; y: number }> = []

          for (let s = 0; s <= steps; s += 1) {
               const u = s / steps
               const spineT = tStart + (tEnd - tStart) * u
               const pos = this.sampleSpineAt(spine, spineT)
               // Gently follow the slipstream without spiky vertical flaring
               const flareOffset = yOffset * (1 + spineT * 0.14)
               // Double-tapered needle profile: 0 at both front & back tips, peak at middle
               const halfW = maxHalfWidth * Math.sin(u * Math.PI)
               topPts.push({ x: pos.x, y: pos.y + flareOffset - halfW })
               botPts.push({ x: pos.x, y: pos.y + flareOffset + halfW })
          }

          const polygon = [...topPts, ...botPts.reverse()]
          gfx.fillStyle(color, alpha)
          gfx.fillPoints(polygon, true)
     }

     private sampleSpineAt(spine: readonly TrailSample[], t: number): TrailSample {
          const clamped = Phaser.Math.Clamp(t, 0, 1)
          const f = clamped * (spine.length - 1)
          const idx = Math.min(spine.length - 2, Math.floor(f))
          const frac = f - idx
          const a = spine[idx]
          const b = spine[idx + 1]
          return {
               x: a.x + (b.x - a.x) * frac,
               y: a.y + (b.y - a.y) * frac,
          }
     }

     private spawnSonicRing(
          x: number,
          y: number,
          color: number,
          coreColor: number,
          scaleBias: number,
     ) {
          if (this.sonicRings.length >= MAX_SONIC_RINGS) {
               this.sonicRings.shift()
          }
          this.sonicRings.push({
               x,
               y,
               age: 0,
               duration: 0.28,
               color,
               coreColor,
               scaleBias,
          })
     }

     private updateAndDrawSonicRings(dt: number, frozen: boolean) {
          const gfx = this.additiveGraphics
          for (let i = this.sonicRings.length - 1; i >= 0; i -= 1) {
               const ring = this.sonicRings[i]
               if (!frozen) {
                    ring.age += dt
                    ring.x -= 52 * dt
               }
               if (ring.age >= ring.duration) {
                    this.sonicRings.splice(i, 1)
                    continue
               }
               const t = ring.age / ring.duration
               const easeOut = 1 - Math.pow(1 - t, 3)
               const alpha = (1 - t) * (1 - t)
               const rx = (5 + easeOut * 11) * ring.scaleBias
               const ry = (14 + easeOut * 26) * ring.scaleBias

               gfx.lineStyle(5 * (1 - t * 0.5), ring.color, alpha * 0.35)
                    .strokeEllipse(ring.x, ring.y, rx * 2, ry * 2)
               gfx.lineStyle(2 * (1 - t * 0.4), ring.coreColor, alpha * 0.85)
                    .strokeEllipse(ring.x, ring.y, rx * 2, ry * 2)
          }
     }

     private emitRunnerParticles(
          input: TrailRunnerInput,
          state: RunnerTrailState,
          palette: TrailPalette,
          dt: number,
          budgetScale: number,
     ) {
          // 1. Speed sparks / energy motes (Tier 2 & Tier 3)
          if (state.tier >= 2) {
               state.sparkCooldown -= dt * budgetScale
               if (state.sparkCooldown <= 0) {
                    const interval = state.tier === 3 ? 0.032 : 0.058
                    state.sparkCooldown = interval * (0.7 + this.nextRand() * 0.6)
                    this.spawnParticle({
                         kind: 'spark',
                         x: input.x - 16 - this.nextRand() * 16,
                         y: input.y + input.bounce * 0.25 - 9 + (this.nextRand() - 0.5) * 24,
                         vx: -(125 + this.nextRand() * 130) * (state.tier === 3 ? 1.25 : 1),
                         vy: (this.nextRand() - 0.5) * 26,
                         life: 0.22 + this.nextRand() * 0.18,
                         tint: this.nextRand() > 0.28 ? palette.spark : 0xffffff,
                         startScaleX: 0.72 + this.nextRand() * 0.55,
                         startScaleY: 0.46 + this.nextRand() * 0.28,
                         endScaleX: 0.18,
                         endScaleY: 0.1,
                         startAlpha: 0.96 * state.intensity,
                         drag: 2.0,
                    })
               }
          }

          // 2. Subtle road dust puffs kicked up near runner's feet
          state.dustCooldown -= dt * budgetScale
          if (state.dustCooldown <= 0) {
               const interval = state.tier >= 2 ? 0.075 : 0.12
               state.dustCooldown = interval * (0.75 + this.nextRand() * 0.55)
               this.spawnParticle({
                    kind: 'dust',
                    x: input.x - 18 - this.nextRand() * 8,
                    y: input.y + 16 + (this.nextRand() - 0.5) * 8,
                    vx: -(36 + this.nextRand() * 44),
                    vy: -(6 + this.nextRand() * 14),
                    life: 0.32 + this.nextRand() * 0.22,
                    tint: state.tier === 3 ? 0xffe4b8 : 0xbce6ff,
                    startScaleX: 0.32 + this.nextRand() * 0.2,
                    startScaleY: 0.26 + this.nextRand() * 0.16,
                    endScaleX: 0.95,
                    endScaleY: 0.72,
                    startAlpha: (state.tier >= 2 ? 0.34 : 0.22) * state.intensity,
                    drag: 3.0,
               })
          }
     }

     private spawnParticle(cfg: {
          kind: 'spark' | 'dust'
          x: number
          y: number
          vx: number
          vy: number
          life: number
          tint: number
          startScaleX: number
          startScaleY: number
          endScaleX: number
          endScaleY: number
          startAlpha: number
          drag: number
     }) {
          const slot = this.particles.find((p) => !p.active)
          if (!slot) return

          slot.active = true
          slot.kind = cfg.kind
          slot.vx = cfg.vx
          slot.vy = cfg.vy
          slot.age = 0
          slot.life = cfg.life
          slot.startScaleX = cfg.startScaleX
          slot.startScaleY = cfg.startScaleY
          slot.endScaleX = cfg.endScaleX
          slot.endScaleY = cfg.endScaleY
          slot.startAlpha = cfg.startAlpha
          slot.drag = cfg.drag

          slot.sprite
               .setTexture(cfg.kind === 'spark' ? SPARK_TEXTURE_KEY : DUST_TEXTURE_KEY)
               .setPosition(cfg.x, cfg.y)
               .setTint(cfg.tint)
               .setAlpha(cfg.startAlpha)
               .setScale(cfg.startScaleX, cfg.startScaleY)
               .setRotation(cfg.kind === 'spark' ? Math.atan2(cfg.vy, cfg.vx) : this.nextRand() * Math.PI * 2)
               .setBlendMode(cfg.kind === 'spark' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL)
               .setDepth(cfg.kind === 'spark' ? 3.55 : 3.25)
               .setVisible(true)
     }

     private updateParticles(dt: number, frozen: boolean) {
          if (frozen || dt <= 0) return
          for (const p of this.particles) {
               if (!p.active) continue
               p.age += dt
               if (p.age >= p.life) {
                    p.active = false
                    p.sprite.setVisible(false)
                    continue
               }
               const t = p.age / p.life
               const damp = Math.exp(-p.drag * dt)
               p.vx *= damp
               p.vy *= damp
               p.sprite.x += p.vx * dt
               p.sprite.y += p.vy * dt
               const sx = p.startScaleX + (p.endScaleX - p.startScaleX) * t
               const sy = p.startScaleY + (p.endScaleY - p.startScaleY) * t
               const fade = p.kind === 'dust' ? Math.pow(1 - t, 1.35) : (1 - t * t)
               p.sprite.setScale(sx, sy).setAlpha(p.startAlpha * fade)
               if (p.kind === 'spark') {
                    p.sprite.setRotation(Math.atan2(p.vy, p.vx))
               }
          }
     }

     private ensureParticleTextures() {
          if (!this.scene.textures.exists(SPARK_TEXTURE_KEY)) {
               const tex = this.scene.textures.createCanvas(SPARK_TEXTURE_KEY, 32, 10)
               if (tex) {
                    const ctx = tex.getContext()
                    const grad = ctx.createLinearGradient(0, 5, 32, 5)
                    grad.addColorStop(0, 'rgba(255, 255, 255, 0)')
                    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.75)')
                    grad.addColorStop(0.85, 'rgba(255, 255, 255, 1)')
                    grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
                    ctx.fillStyle = grad
                    ctx.beginPath()
                    ctx.ellipse(16, 5, 15, 2.6, 0, 0, Math.PI * 2)
                    ctx.fill()
                    tex.refresh()
               }
          }

          if (!this.scene.textures.exists(DUST_TEXTURE_KEY)) {
               const tex = this.scene.textures.createCanvas(DUST_TEXTURE_KEY, 32, 32)
               if (tex) {
                    const ctx = tex.getContext()
                    const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15)
                    grad.addColorStop(0, 'rgba(255, 255, 255, 0.9)')
                    grad.addColorStop(0.45, 'rgba(220, 240, 255, 0.45)')
                    grad.addColorStop(1, 'rgba(200, 230, 255, 0)')
                    ctx.fillStyle = grad
                    ctx.fillRect(0, 0, 32, 32)
                    tex.refresh()
               }
          }
     }

     private nextRand() {
          let x = this.rngState
          x ^= x << 13
          x ^= x >>> 17
          x ^= x << 5
          this.rngState = x >>> 0
          return this.rngState / 4294967296
     }
}
