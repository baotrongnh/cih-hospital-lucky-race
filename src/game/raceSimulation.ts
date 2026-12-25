import type { RaceMode, Racer } from '../types'

export type RaceEvent = 'burst' | 'fatigue' | 'recovery' | 'momentum' | 'slowdown' | 'overdrive' | 'final-sprint'

export type RacerPerformanceState =
     | 'starting'
     | 'competing'
     | 'bursting'
     | 'fatigued'
     | 'recovering'
     | 'momentum'
     | 'sprinting'
     | 'finished'
     | 'race-ended'
     | 'time-expired'

export interface RacerPerformanceProfile {
     archetype: RacerArchetypeName
     acceleration: number
     maxSpeed: number
     earlyLeaderStrength: number
     startStrength: number
     lateStrength: number
     endurance: number
     consistency: number
     burstChance: number
     recoveryRate: number
     sprintStrength: number
     fatigueResistance: number
     fatigueThreshold: number
     fatigueAccumulation: number
     maxFatigue: number
}

export interface RacerPosition {
     progress: number
     lateralOffset: number
     velocity: number
     lateralVelocity: number
}

export interface RacerRaceState {
     racer: Racer
     performance: RacerPerformanceProfile
     position: RacerPosition
     longitudinalPosition: number
     acceleration: number
     targetSpeed: number
     fatigue: number
     performanceState: RacerPerformanceState
     activeEvent: RaceEvent | null
     eventTimeRemaining: number
     eventCooldown: number
     nextEventIn: number
     finishTimestamp: number | null
     finished: boolean
     finalSprintAvailable: boolean
     finalSprintAt: number
     form: number
}

export interface RaceEngineOptions {
     seed: string
     mode: RaceMode
     durationSeconds: number
     targetWinnerId?: string
}

export interface RaceEngineSnapshot {
     seed: string
     elapsed: number
     complete: boolean
     mode: RaceMode
     durationSeconds: number
     distance: number
     racers: readonly RacerRaceState[]
     rankings: readonly RacerRaceState[]
}

const FIXED_STEP = 1 / 120
const TRACK_DISTANCE = 1000
const DURATION_CALIBRATION = 1.47

const hashSeed = (value: string) => {
     let hash = 2166136261
     for (let index = 0; index < value.length; index += 1) {
          hash ^= value.charCodeAt(index)
          hash = Math.imul(hash, 16777619)
     }
     return hash >>> 0 || 1
}

export const createSeededRandom = (seed: string) => {
     let state = hashSeed(seed)
     return () => {
          state ^= state << 13
          state ^= state >>> 17
          state ^= state << 5
          return (state >>> 0) / 4294967296
     }
}

export const createRaceSeed = (requestedSeed = '') => {
     const seed = requestedSeed.trim()
     if (seed) return seed

     const randomBytes = new Uint32Array(2)
     globalThis.crypto?.getRandomValues?.(randomBytes)
     const entropy = randomBytes[0] || Math.floor(Math.random() * 2 ** 32)
     const suffix = randomBytes[1] || Math.floor(Math.random() * 2 ** 32)
     return `${Date.now().toString(36)}-${entropy.toString(36)}-${suffix.toString(36)}`
}

const randomBetween = (random: () => number, min: number, max: number) => min + random() * (max - min)
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

type RacerArchetypeName = 'fast-starter' | 'endurance' | 'late-bloomer' | 'burst' | 'balanced' | 'final-sprinter'

interface RacerArchetype {
     name: RacerArchetypeName
     acceleration: number
     maxSpeed: number
     start: number
     late: number
     endurance: number
     consistency: number
     burst: number
     recovery: number
     sprint: number
     resistance: number
     fatigueThreshold: number
     fatigue: number
}

const createPerformanceProfile = (
     random: () => number,
     baseSpeed: number,
     isEarlyLeader: boolean,
     earlyLeaderScale: number,
): RacerPerformanceProfile => {
     const archetypeIndex = Math.floor(random() * 6)
     const style: RacerArchetype = ([
          { name: 'fast-starter', acceleration: 1.35, maxSpeed: 0.98, start: 0.23, late: -0.03, endurance: 0.62, consistency: 0.58, burst: 0.85, recovery: 0.82, sprint: 0.74, resistance: 0.58, fatigueThreshold: 0.69, fatigue: 0.9 },
          { name: 'endurance', acceleration: 0.9, maxSpeed: 1.02, start: 0.01, late: 0.08, endurance: 1.14, consistency: 1.16, burst: 0.72, recovery: 1.2, sprint: 0.76, resistance: 1.2, fatigueThreshold: 0.9, fatigue: 0.55 },
          { name: 'late-bloomer', acceleration: 0.82, maxSpeed: 0.98, start: -0.16, late: 0.24, endurance: 0.98, consistency: 0.93, burst: 0.94, recovery: 1.32, sprint: 1.08, resistance: 1.04, fatigueThreshold: 0.82, fatigue: 0.66 },
          { name: 'burst', acceleration: 1.12, maxSpeed: 1.04, start: 0.08, late: 0.06, endurance: 0.72, consistency: 0.52, burst: 1.45, recovery: 0.9, sprint: 0.94, resistance: 0.72, fatigueThreshold: 0.72, fatigue: 0.95 },
          { name: 'balanced', acceleration: 1, maxSpeed: 1, start: 0.04, late: 0.06, endurance: 0.91, consistency: 1.08, burst: 0.94, recovery: 1, sprint: 0.94, resistance: 0.94, fatigueThreshold: 0.8, fatigue: 0.72 },
          { name: 'final-sprinter', acceleration: 0.88, maxSpeed: 1, start: -0.07, late: 0.12, endurance: 0.83, consistency: 0.82, burst: 0.94, recovery: 1.08, sprint: 1.48, resistance: 0.88, fatigueThreshold: 0.77, fatigue: 0.75 },
     ] satisfies RacerArchetype[])[archetypeIndex]

     return {
          archetype: style.name,
          acceleration: baseSpeed * randomBetween(random, 0.72, 1.24) * style.acceleration
               * (isEarlyLeader ? 1 + earlyLeaderScale * 0.3 : 1),
          maxSpeed: baseSpeed * (0.7 + 0.9 * random() ** 2) * style.maxSpeed,
          earlyLeaderStrength: isEarlyLeader ? randomBetween(random, 0.62, 0.78) : 0,
          startStrength: style.start + randomBetween(random, -0.1, 0.1),
          lateStrength: style.late + randomBetween(random, -0.1, 0.1),
          endurance: clamp(randomBetween(random, 0.78, 1.12) * style.endurance, 0.38, 0.99),
          consistency: clamp(randomBetween(random, 0.78, 1.12) * style.consistency, 0.22, 0.99),
          burstChance: clamp(randomBetween(random, 0.72, 1.16) * style.burst * 0.48, 0.18, 0.76),
          recoveryRate: randomBetween(random, 0.045, 0.09) * style.recovery,
          sprintStrength: clamp(randomBetween(random, 0.82, 1.18) * style.sprint * 0.23, 0.06, 0.34),
          fatigueResistance: clamp(
               randomBetween(random, 0.8, 1.12) * style.resistance - (isEarlyLeader ? 0.16 : 0),
               0.24,
               0.98,
          ),
          fatigueThreshold: clamp(
               style.fatigueThreshold + randomBetween(random, -0.06, 0.06) - (isEarlyLeader ? 0.12 : 0),
               0.46,
               0.96,
          ),
          fatigueAccumulation: randomBetween(random, 0.8, 1.2) * style.fatigue * (isEarlyLeader ? 1.5 : 1),
          maxFatigue: randomBetween(random, 0.72, 0.96),
     }
}

const eventState: Record<RaceEvent, RacerPerformanceState> = {
     burst: 'bursting',
     fatigue: 'fatigued',
     recovery: 'recovering',
     momentum: 'momentum',
     slowdown: 'fatigued',
     overdrive: 'bursting',
     'final-sprint': 'sprinting',
}

interface RaceDrama {
     eventChance: number
     leaderGap: number
     leaderProgress: number
     progressSpread: number
     contenderCount: number
     targetContenderCount: number
     averageFatigue: number
     overtakeRate: number
}

interface LateSurge {
     leaderId: string
     challengerId: string
}

export class RaceEngine {
     readonly seed: string
     readonly mode: RaceMode
     readonly durationSeconds: number
     readonly distance = TRACK_DISTANCE

     private readonly racers: RacerRaceState[]
     private readonly racersById = new Map<string, RacerRaceState>()
     private readonly racerRandoms = new Map<string, () => number>()
     private readonly previousLongitudinal: Float64Array
     private readonly previousVelocity: Float64Array
     private readonly previousAcceleration: Float64Array
     private readonly previousFatigue: Float64Array
     private readonly previousForm: Float64Array
     private readonly previousPerfState: RacerPerformanceState[]
     private accumulator = 0
     private elapsed = 0
     private complete = false
     private readonly baseSpeed: number
     private readonly previousRanks = new Map<string, number>()
     private readonly tieBreakOrder = new Map<string, number>()
     private readonly earlyLeaderScale: number
     private readonly targetWinnerId: string | null
     private lateSurge: LateSurge | null = null
     private quietOvertakeTime = 0
     private drama: RaceDrama = {
          eventChance: 1,
          leaderGap: 0,
          leaderProgress: 0,
          progressSpread: 0,
          contenderCount: 0,
          targetContenderCount: 3,
          averageFatigue: 0,
          overtakeRate: 0,
     }

     constructor(racers: Racer[], options: RaceEngineOptions) {
          if (racers.length < 2) throw new RangeError('A race requires at least two racers.')
          if (!Number.isFinite(options.durationSeconds) || options.durationSeconds <= 0) {
               throw new RangeError('Race duration must be a positive number.')
          }

          this.seed = options.seed
          this.mode = options.mode
          this.durationSeconds = options.durationSeconds
          this.targetWinnerId = options.targetWinnerId && racers.some((racer) => racer.id === options.targetWinnerId)
               ? options.targetWinnerId
               : null
          const fieldSizeCalibration = 1 + 0.025 * Math.log2(racers.length / 5)
          this.baseSpeed = TRACK_DISTANCE / (options.durationSeconds * DURATION_CALIBRATION * fieldSizeCalibration)
          this.earlyLeaderScale = clamp(0.75 + 0.06 * Math.log2(racers.length / 5), 0.75, 1)
          const earlyLeaderIds = new Set(
               racers
                    .map((racer) => ({
                         id: racer.id,
                         randomKey: createSeededRandom(`${options.seed}-early-leader-${racer.id}`)(),
                    }))
                    .sort((first, second) => first.randomKey - second.randomKey)
                    .slice(0, 2)
                    .map(({ id }) => id),
          )
          this.racers = racers.map((racer) => {
               const random = createSeededRandom(`${options.seed}-racer-${racer.id}`)
               this.racerRandoms.set(racer.id, random)
               const performance = createPerformanceProfile(
                    random,
                    this.baseSpeed,
                    earlyLeaderIds.has(racer.id),
                    this.earlyLeaderScale,
               )
               return {
                    racer,
                    performance,
                    position: {
                         progress: 0,
                         lateralOffset: 0,
                         velocity: 0,
                         lateralVelocity: 0,
                    },
                    longitudinalPosition: 0,
                    acceleration: 0,
                    targetSpeed: performance.maxSpeed,
                    fatigue: 0,
                    performanceState: 'starting',
                    activeEvent: null,
                    eventTimeRemaining: 0,
                    eventCooldown: randomBetween(random, 1.2, 3.2),
                    nextEventIn: randomBetween(random, 2.8, 5.2),
                    finishTimestamp: null,
                    finished: false,
                    finalSprintAvailable: true,
                    finalSprintAt: randomBetween(random, 0.79, 0.88),
                    form: randomBetween(random, 0.91, 1.06),
               }
          })
          this.racers.forEach((racer) => {
               this.racersById.set(racer.racer.id, racer)
               this.previousRanks.set(racer.racer.id, 0)
               this.tieBreakOrder.set(
                    racer.racer.id,
                    createSeededRandom(`${options.seed}-tie-break-${racer.racer.id}`)(),
               )
          })
          this.previousLongitudinal = new Float64Array(this.racers.length)
          this.previousVelocity = new Float64Array(this.racers.length)
          this.previousAcceleration = new Float64Array(this.racers.length)
          this.previousFatigue = new Float64Array(this.racers.length)
          this.previousForm = new Float64Array(this.racers.length)
          this.previousPerfState = this.racers.map((racer) => racer.performanceState)
          if (this.targetWinnerId) {
               const target = this.racersById.get(this.targetWinnerId)
               if (target) {
                    target.performance.maxSpeed = Math.max(target.performance.maxSpeed, this.baseSpeed * 1.15)
                    target.performance.endurance = Math.max(target.performance.endurance, 0.72)
                    target.performance.fatigueResistance = Math.max(target.performance.fatigueResistance, 0.65)
                    target.performance.sprintStrength = Math.max(target.performance.sprintStrength, 0.24)
                    target.targetSpeed = target.performance.maxSpeed
               }
          }
     }

     advance(deltaSeconds: number) {
          if (this.complete || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return
          this.accumulator += deltaSeconds

          while (this.accumulator + Number.EPSILON >= FIXED_STEP && !this.complete) {
               const timeRemaining = this.mode === 'timer'
                    ? this.durationSeconds - this.elapsed
                    : FIXED_STEP
               const step = Math.min(FIXED_STEP, timeRemaining)
               if (step <= 0) {
                    this.complete = true
                    break
               }
               this.simulateStep(step)
               this.accumulator -= step
          }
     }

     isComplete() {
          return this.complete
     }

     getElapsedTime() {
          return this.elapsed
     }

     getRacers(): readonly RacerRaceState[] {
          return this.racers
     }

     getRankings(): RacerRaceState[] {
          return [...this.racers].sort((first, second) => {
               if (first.finished && second.finished) {
                    return (first.finishTimestamp ?? 0) - (second.finishTimestamp ?? 0)
                         || (this.tieBreakOrder.get(first.racer.id) ?? 0) - (this.tieBreakOrder.get(second.racer.id) ?? 0)
               }
               if (first.finished !== second.finished) return first.finished ? -1 : 1
               return second.longitudinalPosition - first.longitudinalPosition
                    || (this.tieBreakOrder.get(first.racer.id) ?? 0) - (this.tieBreakOrder.get(second.racer.id) ?? 0)
          })
     }

     getSnapshot(): RaceEngineSnapshot {
          return {
               seed: this.seed,
               elapsed: this.elapsed,
               complete: this.complete,
               mode: this.mode,
               durationSeconds: this.durationSeconds,
               distance: this.distance,
               racers: this.racers,
               rankings: this.getRankings(),
          }
     }

     private simulateStep(deltaSeconds: number) {
          const stepStart = this.elapsed
          this.updateRacePacing(deltaSeconds)
          for (let index = 0; index < this.racers.length; index += 1) {
               const racer = this.racers[index]
               this.previousLongitudinal[index] = racer.longitudinalPosition
               this.previousVelocity[index] = racer.position.velocity
               this.previousAcceleration[index] = racer.acceleration
               this.previousFatigue[index] = racer.fatigue
               this.previousForm[index] = racer.form
               this.previousPerfState[index] = racer.performanceState
          }
          for (const racer of this.racers) this.updateRacer(racer, deltaSeconds, stepStart)
          this.elapsed = Math.min(this.durationSeconds, stepStart + deltaSeconds)

          let firstFinisher: RacerRaceState | undefined
          if (this.mode === 'distance') {
               for (let index = 0; index < this.racers.length; index += 1) {
                    const candidate = this.racers[index]
                    if (!candidate.finished) continue
                    if (!firstFinisher
                         || (candidate.finishTimestamp ?? 0) < (firstFinisher.finishTimestamp ?? 0)
                         || ((candidate.finishTimestamp ?? 0) === (firstFinisher.finishTimestamp ?? 0)
                              && (this.tieBreakOrder.get(candidate.racer.id) ?? 0) < (this.tieBreakOrder.get(firstFinisher.racer.id) ?? 0))) {
                         firstFinisher = candidate
                    }
               }
          }

          if (firstFinisher) {
               this.complete = true
               this.elapsed = firstFinisher.finishTimestamp ?? this.elapsed
               const fraction = clamp(((firstFinisher.finishTimestamp ?? stepStart) - stepStart) / deltaSeconds, 0, 1)
               for (let index = 0; index < this.racers.length; index += 1) {
                    const racer = this.racers[index]
                    if (racer === firstFinisher) continue
                    racer.longitudinalPosition = this.previousLongitudinal[index]
                         + (racer.longitudinalPosition - this.previousLongitudinal[index]) * fraction
                    racer.position.velocity = this.previousVelocity[index]
                         + (racer.position.velocity - this.previousVelocity[index]) * fraction
                    racer.acceleration = this.previousAcceleration[index]
                         + (racer.acceleration - this.previousAcceleration[index]) * fraction
                    racer.fatigue = this.previousFatigue[index]
                         + (racer.fatigue - this.previousFatigue[index]) * fraction
                    racer.form = this.previousForm[index]
                         + (racer.form - this.previousForm[index]) * fraction
                    racer.position.progress = clamp(racer.longitudinalPosition / this.distance, 0, 1)
                    racer.performanceState = this.previousPerfState[index]
                    racer.finished = false
                    racer.finishTimestamp = null
                    racer.position.velocity = 0
                    racer.acceleration = 0
                    racer.performanceState = 'race-ended'
                    racer.activeEvent = null
                    racer.eventTimeRemaining = 0
               }
          } else if (this.mode === 'timer' && this.elapsed >= this.durationSeconds) {
               if (this.targetWinnerId) {
                    const target = this.racersById.get(this.targetWinnerId)
                    let topNonTarget: RacerRaceState | undefined
                    for (let index = 0; index < this.racers.length; index += 1) {
                         const candidate = this.racers[index]
                         if (candidate.racer.id === this.targetWinnerId) continue
                         if (!topNonTarget || candidate.longitudinalPosition > topNonTarget.longitudinalPosition) {
                              topNonTarget = candidate
                         }
                    }
                    if (target && topNonTarget && target.longitudinalPosition <= topNonTarget.longitudinalPosition) {
                         target.longitudinalPosition = Math.min(this.distance, topNonTarget.longitudinalPosition + 1.5)
                         target.position.progress = clamp(target.longitudinalPosition / this.distance, 0, 1)
                    }
                    if (target && topNonTarget?.finished) {
                         target.finished = true
                         target.finishTimestamp = Math.max(0, (topNonTarget.finishTimestamp ?? this.elapsed) - 0.01)
                    }
               }
               this.complete = true
               this.racers.forEach((racer) => {
                    if (!racer.finished) {
                         racer.position.velocity = 0
                         racer.acceleration = 0
                         racer.performanceState = 'time-expired'
                         racer.activeEvent = null
                         racer.eventTimeRemaining = 0
                    }
               })
          }
     }

     private updateRacer(racer: RacerRaceState, deltaSeconds: number, stepStart: number) {
          if (racer.finished) return

          const { performance } = racer
          const random = this.racerRandoms.get(racer.racer.id)
          if (!random) throw new Error(`Missing random stream for racer ${racer.racer.id}.`)
          this.updateEvents(racer, deltaSeconds, random)

          const event = racer.activeEvent
          const progress = racer.position.progress
          const startPhase = 1 - smoothStep(0.08, 0.25, progress)
          const latePhase = smoothStep(0.57, 0.84, progress)
          const earlyLeaderPhase = performance.earlyLeaderStrength > 0
               ? 1 - smoothStep(3, 8, stepStart)
               : 0
          const exertion = clamp(racer.position.velocity / Math.max(this.baseSpeed, 1), 0, 1.5)
          const fatigueLoad = Math.max(0, exertion - performance.fatigueThreshold)
          const recoveryMultiplier = event === 'recovery' ? 2.2 : 0.38
          const fatigueCrash = event === 'fatigue' || event === 'slowdown'
          const enduranceFatigueFactor = 1.25 - performance.endurance * 0.5
          const fatigueGain = fatigueLoad * performance.fatigueAccumulation
               * enduranceFatigueFactor * 0.042
               * (1 + earlyLeaderPhase * 2.6)
          const recovery = performance.recoveryRate * recoveryMultiplier
               * (0.85 + performance.endurance * 0.15)
               * (fatigueLoad < 0.08 ? 1.35 : 0.55)
          racer.fatigue = clamp(
               racer.fatigue + (fatigueGain + (fatigueCrash ? 0.018 : 0)) * deltaSeconds - recovery * deltaSeconds,
               0,
               performance.maxFatigue,
          )

          const earlyLeaderWear = performance.earlyLeaderStrength * (1 - earlyLeaderPhase * 0.5) * 0.42
          const fatiguePenalty = racer.fatigue
               * ((1 - performance.fatigueResistance) * 1.12 + earlyLeaderWear)
          const eventSpeedMultiplier = event === 'burst'
               ? 1.22
               : event === 'momentum'
                    ? 1.13
                    : event === 'overdrive'
                         ? 1.3
                         : event === 'fatigue' || event === 'slowdown'
                              ? event === 'slowdown' ? 0.62 : 0.74
                         : 1
          const performanceCurve = 1
               + performance.startStrength * startPhase
               + performance.lateStrength * latePhase
               + performance.earlyLeaderStrength * earlyLeaderPhase
          const sprintMultiplier = event === 'final-sprint'
               ? 1 + performance.sprintStrength * (0.72 + latePhase * 0.5)
               : 1
          const lateSurgeTarget = this.getLateSurgeTargetSpeed(racer)
          const earlyLeaderExhaustion = performance.earlyLeaderStrength > 0
               ? smoothStep(0.2, 0.55, racer.fatigue) * smoothStep(5, 9, stepStart) * 0.55
               : 0
          const normalSpeedLimit = Math.min(
               performance.maxSpeed * (lateSurgeTarget > 0 ? 3.2 : 1.5 + earlyLeaderPhase * 0.75),
               performance.maxSpeed * Math.max(0.72, performanceCurve) * eventSpeedMultiplier * sprintMultiplier,
          )
          const formNoise = randomBetween(random, -1, 1)
               * (1 - performance.consistency)
               * 0.035
               * Math.sqrt(deltaSeconds)
          const phaseVariation = (random() - 0.5) * (1 - performance.consistency) * 0.012 * Math.sqrt(deltaSeconds)
          const formRecovery = (1 - racer.form) * 0.035 * deltaSeconds
          racer.form = clamp(racer.form + formNoise + phaseVariation + formRecovery, 0.82, 1.14)
          const overdriveCost = event === 'overdrive' ? 0.045 : 0
          const earlyLeaderSpeed = performance.earlyLeaderStrength > 0
               ? this.baseSpeed * (1.05 + earlyLeaderPhase * 2.85 * this.earlyLeaderScale)
               : 0
          const speedLimit = Math.max(normalSpeedLimit, earlyLeaderSpeed, lateSurgeTarget * 1.08)
          const normalTargetSpeed = Math.max(
               performance.maxSpeed * performanceCurve * racer.form
                    * (1 - fatiguePenalty - overdriveCost) * sprintMultiplier * eventSpeedMultiplier,
               earlyLeaderSpeed,
          ) * (1 - earlyLeaderExhaustion)
          racer.targetSpeed = clamp(
               Math.max(normalTargetSpeed, lateSurgeTarget),
               performance.maxSpeed * 0.38,
               speedLimit,
          )
          if (this.targetWinnerId && racer.racer.id !== this.targetWinnerId) {
               const target = this.racersById.get(this.targetWinnerId)
               if (target && !target.finished && racer.longitudinalPosition >= this.distance * 0.94 && target.longitudinalPosition < racer.longitudinalPosition + 8) {
                    racer.targetSpeed = Math.min(racer.targetSpeed, this.baseSpeed * 0.45)
               }
          }

          const eventAccelerationMultiplier = (event === 'burst' || event === 'final-sprint' || event === 'overdrive' ? 2.1 : event === 'slowdown' ? 0.65 : 1)
               * (1 + earlyLeaderPhase * 3.2)
          const speedDifference = racer.targetSpeed - racer.position.velocity
          const accelerationLimit = performance.acceleration * eventAccelerationMultiplier
               * (1 - racer.fatigue * (1 - performance.fatigueResistance) * 0.42)
          const decelerationLimit = performance.acceleration * 1.35
          racer.acceleration = clamp(speedDifference / Math.max(deltaSeconds, FIXED_STEP), -decelerationLimit, accelerationLimit)
          const previousPosition = racer.longitudinalPosition
          const previousVelocity = racer.position.velocity
          racer.position.velocity = clamp(
               racer.position.velocity + racer.acceleration * deltaSeconds,
               0,
               speedLimit,
          )
          racer.longitudinalPosition += (previousVelocity + racer.position.velocity) * 0.5 * deltaSeconds
          if (this.targetWinnerId && racer.racer.id !== this.targetWinnerId && racer.longitudinalPosition >= this.distance - 1.5) {
               const target = this.racersById.get(this.targetWinnerId)
               if (target && !target.finished) {
                    racer.longitudinalPosition = Math.min(racer.longitudinalPosition, this.distance - 1.5)
                    racer.position.velocity = Math.min(racer.position.velocity, this.baseSpeed * 0.15)
               }
          }
          racer.position.progress = clamp(racer.longitudinalPosition / this.distance, 0, 1)

          if (racer.longitudinalPosition >= this.distance) {
               const crossingTime = solveCrossingTime(
                    this.distance - previousPosition,
                    previousVelocity,
                    (racer.position.velocity - previousVelocity) / deltaSeconds,
                    deltaSeconds,
               )
               racer.longitudinalPosition = this.distance
               racer.position.progress = 1
               racer.position.velocity = 0
               racer.acceleration = 0
               racer.finished = true
               racer.finishTimestamp = stepStart + crossingTime
               racer.performanceState = 'finished'
               racer.activeEvent = null
               racer.eventTimeRemaining = 0
          } else if (racer.activeEvent) {
               racer.performanceState = eventState[racer.activeEvent]
          } else if (stepStart < 1.2) {
               racer.performanceState = 'starting'
          } else if (racer.fatigue > 0.3) {
               racer.performanceState = 'fatigued'
          } else {
               racer.performanceState = 'competing'
          }
     }

     private updateEvents(racer: RacerRaceState, deltaSeconds: number, random: () => number) {
          racer.eventCooldown = Math.max(0, racer.eventCooldown - deltaSeconds)
          if (racer.activeEvent) {
               racer.eventTimeRemaining -= deltaSeconds
               if (racer.eventTimeRemaining <= 0) {
                    if (racer.activeEvent === 'overdrive') {
                         racer.fatigue = clamp(racer.fatigue + randomBetween(random, 0.14, 0.24), 0, racer.performance.maxFatigue)
                    }
                    racer.activeEvent = null
                    racer.eventTimeRemaining = 0
                    racer.eventCooldown = randomBetween(random, 2.2, 4.8)
               }
          }

          const progress = racer.position.progress
          if (racer.finalSprintAvailable && progress >= racer.finalSprintAt && !racer.activeEvent) {
               racer.finalSprintAvailable = false
               const gapToLeader = this.drama.leaderProgress - racer.position.progress
               const gapSeconds = gapToLeader > 0
                    ? gapToLeader * this.distance / Math.max(racer.position.velocity, this.baseSpeed * 0.65)
                    : 0
               const sprintWindow = clamp(2 + Math.sqrt(this.racers.length) * 0.18, 2.6, 3.8)
               const sprintEligible = gapSeconds <= sprintWindow
                    || (gapSeconds <= sprintWindow * 1.4
                         && racer.performance.sprintStrength >= 0.27
                         && racer.fatigue < racer.performance.maxFatigue * 0.78)
               if (!sprintEligible) return
               const sprintChance = clamp(
                    (0.24 + racer.performance.sprintStrength * 1.1) * this.getEventOpportunity(racer),
                    0.12,
                    0.58,
               )
               if (random() < sprintChance) {
                    this.activateEvent(racer, 'final-sprint', randomBetween(random, 5, 8))
                    return
               }
          }

          if (racer.activeEvent || racer.eventCooldown > 0) return
          racer.nextEventIn -= deltaSeconds
          if (racer.nextEventIn > 0) return
          racer.nextEventIn = randomBetween(random, 3.2, 6.8)
          const eventChance = clamp(racer.performance.burstChance * this.getEventOpportunity(racer), 0.12, 0.82)
          if (random() > eventChance) {
               if (racer.fatigue > 0.16 && random() < racer.performance.recoveryRate * 4.2) {
                    this.activateEvent(racer, 'recovery', randomBetween(random, 2.4, 4.8))
               }
               return
          }

          const roll = random()
          const avoidPenalty = this.targetWinnerId && racer.racer.id === this.targetWinnerId && progress >= 0.5
          if (roll < 0.28) {
               this.activateEvent(racer, 'burst', randomBetween(random, 1.8, 3.2))
          } else if (roll < 0.49) {
               this.activateEvent(racer, 'momentum', randomBetween(random, 2.8, 5.2))
          } else if (roll < 0.67) {
               this.activateEvent(racer, avoidPenalty ? 'recovery' : 'fatigue', randomBetween(random, 1.8, 3.6))
          } else if (roll < 0.82) {
               this.activateEvent(racer, avoidPenalty ? 'momentum' : 'slowdown', randomBetween(random, 1.1, 2.1))
          } else if (roll < 0.91) {
               this.activateEvent(racer, 'overdrive', randomBetween(random, 1.5, 2.8))
          } else {
               this.activateEvent(racer, 'recovery', randomBetween(random, 2.2, 4.5))
          }
     }

     private getEventOpportunity(racer: RacerRaceState) {
          const gapToLeader = Math.max(0, this.drama.leaderProgress - racer.position.progress)
          const gapSeconds = gapToLeader * this.distance / Math.max(racer.position.velocity, this.baseSpeed * 0.65)
          const chaseOpportunity = gapSeconds > 0 && gapSeconds <= 7
               ? 0.1 * (1 - gapSeconds / 7)
               : 0
          const recoveryOpportunity = racer.fatigue > 0.2 ? racer.performance.recoveryRate * 0.75 : 0
          const spreadOpportunity = this.drama.progressSpread > 0.16 && gapSeconds <= 7 ? 0.04 : 0
          const contenderPressure = this.drama.contenderCount > this.drama.targetContenderCount * 1.8 ? -0.08 : 0
          const fatiguePressure = racer.fatigue > racer.performance.maxFatigue * 0.72 ? -0.05 : 0
          return clamp(
               this.drama.eventChance + chaseOpportunity + recoveryOpportunity + spreadOpportunity
                    + contenderPressure + fatiguePressure,
               0.78,
               1.5,
          )
     }

     private updateRacePacing(deltaSeconds: number) {
          const ranked = [...this.racers].sort((first, second) =>
               second.longitudinalPosition - first.longitudinalPosition
               || (this.tieBreakOrder.get(first.racer.id) ?? 0) - (this.tieBreakOrder.get(second.racer.id) ?? 0),
          )
          const leader = ranked[0]
          const challenger = ranked[1]
          const lateStageReached = this.targetWinnerId
               ? leader?.position.progress >= 0.76
                    || (this.mode === 'timer' && this.elapsed >= this.durationSeconds * 0.7)
               : leader?.position.progress >= 0.78
                    || (this.mode === 'timer' && this.elapsed >= this.durationSeconds * 0.72)
          if (!this.lateSurge && leader && challenger && !leader.finished && lateStageReached) {
               if (this.targetWinnerId) {
                    const target = this.racersById.get(this.targetWinnerId)
                    if (target) {
                         const paceLeader = leader.racer.id === target.racer.id ? challenger : leader
                         this.lateSurge = {
                              leaderId: paceLeader.racer.id,
                              challengerId: target.racer.id,
                         }
                         target.finalSprintAvailable = false
                         this.activateEvent(target, 'final-sprint', Math.max(12, this.durationSeconds * 0.5))
                         if (leader.racer.id !== target.racer.id) {
                              leader.finalSprintAvailable = false
                              this.activateEvent(leader, 'slowdown', Math.max(2.8, Math.min(4.5, this.durationSeconds * 0.08)))
                         }
                         if (challenger.racer.id !== target.racer.id) {
                              challenger.finalSprintAvailable = false
                         }
                    }
               } else {
                    this.lateSurge = {
                         leaderId: leader.racer.id,
                         challengerId: challenger.racer.id,
                    }
                    challenger.finalSprintAvailable = false
                    leader.finalSprintAvailable = false
                    this.activateEvent(challenger, 'final-sprint', Math.max(10, this.durationSeconds * 0.4))
                    this.activateEvent(leader, 'slowdown', Math.max(2.5, Math.min(4, this.durationSeconds * 0.07)))
               }
          }

          let overtakes = 0
          ranked.forEach((racer, rank) => {
               const previousRank = this.previousRanks.get(racer.racer.id)
               if (previousRank !== undefined && rank < previousRank) overtakes += previousRank - rank
               this.previousRanks.set(racer.racer.id, rank)
          })
          this.quietOvertakeTime = overtakes > 0 ? 0 : this.quietOvertakeTime + deltaSeconds

          const leaderGap = ranked.length > 1
               ? (ranked[0].longitudinalPosition - ranked[1].longitudinalPosition) / this.distance
               : 0
          const progressSpread = ranked.length > 1
               ? (ranked[0].longitudinalPosition - ranked[ranked.length - 1].longitudinalPosition) / this.distance
               : 0
          const targetContenderCount = clamp(Math.round(2 + Math.sqrt(ranked.length) * 0.4), 3, 8)
          const contenderWindow = Math.max(this.baseSpeed * 3.2, this.distance * 0.018)
          const contenderCount = ranked.filter((racer) =>
               ranked[0].longitudinalPosition - racer.longitudinalPosition <= contenderWindow,
          ).length
          const averageFatigue = this.racers.reduce((sum, racer) => sum + racer.fatigue, 0) / this.racers.length
          const overtakeRate = overtakes / Math.max(deltaSeconds, FIXED_STEP)
          const staticRaceFactor = smoothStep(1.5, 5, this.quietOvertakeTime)
          const runawayLeaderFactor = smoothStep(0.04, 0.2, leaderGap)
          const closeRaceFactor = 1 - smoothStep(0.005, 0.035, leaderGap)
          const tooManyContenders = smoothStep(targetContenderCount * 1.6, targetContenderCount * 3, contenderCount)
          const depletedPack = smoothStep(0.45, 0.75, averageFatigue)
          this.drama = {
               eventChance: clamp(
                    0.9 + staticRaceFactor * 0.2 + runawayLeaderFactor * 0.18
                         - closeRaceFactor * 0.08 - tooManyContenders * 0.08
                         + depletedPack * 0.08 + Math.min(0.06, overtakeRate * 0.01),
                    0.82,
                    1.32,
               ),
               leaderGap,
               leaderProgress: ranked.length ? ranked[0].position.progress : 0,
               progressSpread,
               contenderCount,
               targetContenderCount,
               averageFatigue,
               overtakeRate,
          }
     }

     private activateEvent(racer: RacerRaceState, event: RaceEvent, duration: number) {
          racer.activeEvent = event
          racer.eventTimeRemaining = duration
     }

     private getLateSurgeTargetSpeed(racer: RacerRaceState) {
          if (this.targetWinnerId && racer.racer.id === this.targetWinnerId) {
               if (!this.lateSurge) {
                    if (this.elapsed > 4 && this.drama.leaderProgress - racer.position.progress > 0.14) {
                         return this.baseSpeed * 1.5
                    }
                    return 0
               }
               let frontNonTarget: RacerRaceState | undefined
               for (let index = 0; index < this.racers.length; index += 1) {
                    const candidate = this.racers[index]
                    if (candidate.racer.id === this.targetWinnerId) continue
                    if (!frontNonTarget || candidate.longitudinalPosition > frontNonTarget.longitudinalPosition) {
                         frontNonTarget = candidate
                    }
               }
               if (!frontNonTarget || frontNonTarget.finished) return 0

               if (this.mode === 'timer') {
                    const remainingTime = Math.max(0.4, this.durationSeconds - this.elapsed)
                    if (racer.longitudinalPosition <= frontNonTarget.longitudinalPosition + 18) {
                         const targetPos = Math.min(
                              this.distance * 0.985,
                              Math.max(frontNonTarget.longitudinalPosition + 28, racer.longitudinalPosition + this.baseSpeed * remainingTime * 0.9),
                         )
                         return Math.max(this.baseSpeed * 1.6, (targetPos - racer.longitudinalPosition) / Math.max(0.45, remainingTime * 0.8))
                    }
                    return Math.max(this.baseSpeed * 1.2, frontNonTarget.position.velocity * 1.06)
               }

               const frontDistance = Math.max(1, this.distance - frontNonTarget.longitudinalPosition)
               const frontTimeToFinish = frontDistance / Math.max(frontNonTarget.position.velocity, this.baseSpeed * 0.65)
               const targetDistance = Math.max(0, this.distance - racer.longitudinalPosition)
               if (racer.longitudinalPosition <= frontNonTarget.longitudinalPosition + 15) {
                    const catchTime = Math.max(0.45, frontTimeToFinish - 0.85)
                    return Math.max(this.baseSpeed * 2.2, (targetDistance / catchTime) * 1.08)
               }
               return Math.max(this.baseSpeed * 1.35, frontNonTarget.position.velocity * 1.08)
          }

          if (racer.racer.id !== this.lateSurge?.challengerId) return 0
          const leader = this.racersById.get(this.lateSurge.leaderId)
          if (!leader || leader.finished) return 0

          const leaderDistance = Math.max(0, this.distance - leader.longitudinalPosition)
          const leaderTimeToFinish = leaderDistance / Math.max(leader.position.velocity, this.baseSpeed * 0.65)
          const challengerDistance = Math.max(0, this.distance - racer.longitudinalPosition)
          const catchTime = Math.max(0.5, leaderTimeToFinish - 0.8)
          return Math.max(this.baseSpeed * 2.5, (challengerDistance / catchTime) * 1.08)
     }
}

const smoothStep = (start: number, end: number, value: number) => {
     const progress = clamp((value - start) / (end - start), 0, 1)
     return progress * progress * (3 - 2 * progress)
}

const solveCrossingTime = (distance: number, velocity: number, acceleration: number, maxTime: number) => {
     if (Math.abs(acceleration) < 1e-8) return clamp(distance / Math.max(velocity, 1e-8), 0, maxTime)
     const discriminant = Math.max(0, velocity * velocity + 2 * acceleration * distance)
     const crossingTime = (-velocity + Math.sqrt(discriminant)) / acceleration
     return clamp(crossingTime, 0, maxTime)
}
