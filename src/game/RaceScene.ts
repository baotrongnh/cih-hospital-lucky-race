import Phaser from 'phaser'
import type { CharacterAnimationState, RaceMode, RacePhase, RaceResult, Racer } from '../types'
import { CHARACTERS, getCharacter } from '../data/characters'
import {
     createRaceSeed,
     createSeededRandom,
     RaceEngine,
     type RacerRaceState,
} from './raceSimulation'
import { BoostTrailRenderer, type TrailRunnerInput } from './boostTrailRenderer'
import { TrackRenderer } from './trackRenderer'

import {
     COUNTDOWN_GO_BANNER_DURATION,
     COUNTDOWN_T1,
     COUNTDOWN_T2,
     COUNTDOWN_T3,
     COUNTDOWN_T_GO,
} from './countdownTiming'

export const RACE_SCENE_WIDTH = 1400
export const RACE_SCENE_HEIGHT = 620

const DESIGN_WIDTH = 1200
const scaleX = (value: number) => value * (RACE_SCENE_WIDTH / DESIGN_WIDTH)

export interface RaceCallbacks {
     onPhaseChange: (phase: RacePhase) => void
     onCountdown: (label: string) => void
     onWinner: (results: RaceResult[], seed: string) => void
     onSeed: (seed: string) => void
     getCountdownAudioTime?: () => number | null
}

export interface StartRaceOptions {
     racers: Racer[]
     mode: RaceMode
     durationSeconds: number
     speed: number
     seed: string
     targetWinnerId?: string
     showNames: boolean
     showNumbers: boolean
     confetti: boolean
}

interface Runner {
     racer: Racer
     image: Phaser.GameObjects.Sprite
     label: Phaser.GameObjects.Text
     numberLabel: Phaser.GameObjects.Text
     simulation: RacerRaceState | null
     baseScaleX: number
     baseScaleY: number
     positionX: number
     positionY: number
     startX: number
     startY: number
     progress: number
     wobble: number
     animationRate: number
     lastKnownRank: number
     overtakingUntil: number
     hasFinished: boolean
     animationState: CharacterAnimationState
     animationElapsed: number
     animationFrame: number
}

interface ConfettiPiece {
     graphics: Phaser.GameObjects.Rectangle
     velocityX: number
     velocityY: number
     spin: number
     flutterSpeed: number
     flutterPhase: number
}

export class RaceScene extends Phaser.Scene {
     private callbacks: RaceCallbacks | null = null
     private racers: Racer[] = []
     private runners: Runner[] = []
     private runnersById = new Map<string, Runner>()
     private trackRenderer: TrackRenderer | null = null
     private boostTrailRenderer: BoostTrailRenderer | null = null
     private shadowGraphics: Phaser.GameObjects.Graphics | null = null
     private readonly startLineX = scaleX(132)
     private readonly startRunnerX = this.startLineX - 66
     private readonly finishLineX = scaleX(1138)
     private raceOptions: StartRaceOptions | null = null
     private raceEngine: RaceEngine | null = null
     private phase: RacePhase = 'setup'
     private countdownElapsed = 0
     private goBannerRemaining = 0
     private raceElapsed = 0
     private countdownLabel = ''
     private winnerSeed = ''
     private random = Math.random
     private raceClock = 0
     private confettiPieces: ConfettiPiece[] = []
     private readonly trackHeight = 620
     private readonly racerSize = 92
     private readonly trackTop = 150
     private showNames = false
     private showNumbers = true

     constructor(onReady: (scene: RaceScene) => void) {
          super({ key: 'RaceScene' })
          this.onReady = onReady
     }

     private readonly onReady: (scene: RaceScene) => void

     preload() {
          this.load.image('hospital-dept-logo', '/assets/logo2.png')
          CHARACTERS.forEach((character) => {
               for (const [state, animation] of Object.entries(character.animations)) {
                    animation.frames.forEach((path, index) => {
                         this.load.image(`${character.id}-${state}-${index}`, path)
                    })
               }
          })
     }

     create() {
          const renderScale = this.scale.width / RACE_SCENE_WIDTH
          this.cameras.main
               .setViewport(0, 0, this.scale.width, this.scale.height)
               .setZoom(renderScale)
               .setScroll(
                    (RACE_SCENE_WIDTH - this.scale.width) / 2,
                    (RACE_SCENE_HEIGHT - this.scale.height) / 2,
               )

          this.trackRenderer = new TrackRenderer(this, {
               sceneWidth: RACE_SCENE_WIDTH,
               sceneHeight: RACE_SCENE_HEIGHT,
               designWidth: DESIGN_WIDTH,
               trackTop: this.trackTop,
               startLineX: this.startLineX,
               finishLineX: this.finishLineX,
          })
          this.shadowGraphics = this.add.graphics().setDepth(2.5)
          this.boostTrailRenderer = new BoostTrailRenderer(this)

          this.scale.on(Phaser.Scale.Events.RESIZE, this.redrawTrack, this)
          this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleSceneCleanup, this)
          this.events.once(Phaser.Scenes.Events.DESTROY, this.handleSceneCleanup, this)

          this.trackRenderer.setRacerCount(this.racers.length)
          this.trackRenderer.update({
               phase: this.phase,
               countdownLabel: this.countdownLabel,
               leaderProgress: 0,
               deltaSeconds: 0,
          })
          this.onReady(this)
     }

     private handleSceneCleanup() {
          this.scale.off(Phaser.Scale.Events.RESIZE, this.redrawTrack, this)
          this.trackRenderer?.destroy()
          this.trackRenderer = null
          this.boostTrailRenderer?.destroy()
          this.boostTrailRenderer = null
          this.shadowGraphics?.destroy()
          this.shadowGraphics = null
     }

     setCallbacks(callbacks: RaceCallbacks) {
          this.callbacks = callbacks
     }

     setRacers(racers: Racer[]) {
          this.racers = racers
          this.rebuildRunners()
          const state = this.phase === 'racing' ? 'run' : 'idle'
          this.runners.forEach((runner) => this.setRunnerAnimation(runner, state, true))
          this.trackRenderer?.setRacerCount(this.racers.length)
          this.redrawTrack()
     }

     setDisplayOptions(showNames: boolean, showNumbers: boolean) {
          this.showNames = showNames
          this.showNumbers = showNumbers
          const visibleNumbers = new Set<string>()
          if (showNumbers) {
               if (this.runners.length <= 12) {
                    this.runners.forEach((runner) => visibleNumbers.add(runner.racer.id))
               } else {
                    const rankedIds = this.raceEngine?.getRankings().map((state) => state.racer.id)
                         ?? this.runners.map((runner) => runner.racer.id)
                    const labeledYPositions: number[] = []
                    for (const id of rankedIds) {
                         if (visibleNumbers.size >= 10) break
                         const runner = this.runnersById.get(id)
                         if (!runner || labeledYPositions.some((position) => Math.abs(position - runner.positionY) < 30)) continue
                         visibleNumbers.add(id)
                         labeledYPositions.push(runner.positionY)
                    }
               }
          }
          this.runners.forEach((runner, index) => {
               runner.label.setVisible(showNames && (this.runners.length <= 12 || index < 6))
               runner.numberLabel.setVisible(visibleNumbers.has(runner.racer.id))
          })
     }

     refreshLayout() {
          this.redrawTrack()
     }

     startRace(options: StartRaceOptions) {
          this.raceOptions = options
          this.setDisplayOptions(options.showNames, options.showNumbers)
          this.racers = options.racers

          this.winnerSeed = createRaceSeed(options.seed)
          this.raceEngine = new RaceEngine(options.racers, {
               seed: this.winnerSeed,
               mode: options.mode,
               durationSeconds: options.durationSeconds,
               targetWinnerId: options.targetWinnerId,
          })
          this.random = createSeededRandom(`${this.winnerSeed}-visual`)
          this.raceClock = 0
          this.callbacks?.onSeed(this.winnerSeed)

          this.clearConfetti()
          this.boostTrailRenderer?.reset()
          this.raceElapsed = 0
          this.countdownElapsed = 0
          this.goBannerRemaining = 0
          this.countdownLabel = ''
          this.rebuildRunners()
          this.trackRenderer?.setRacerCount(this.racers.length)
          this.setPhase('countdown')
          this.callbacks?.onCountdown('')
          this.redrawTrack()
     }

     togglePause() {
          if (this.phase === 'racing') this.setPhase('paused')
          else if (this.phase === 'paused') this.setPhase('racing')
     }

     setSpeed(speed: number) {
          if (this.raceOptions) this.raceOptions.speed = speed
     }

     resetRace() {
          this.raceOptions = null
          this.raceEngine = null
          this.raceElapsed = 0
          this.countdownElapsed = 0
          this.goBannerRemaining = 0
          this.countdownLabel = ''
          this.clearConfetti()
          this.boostTrailRenderer?.reset()
          this.runners.forEach((runner) => {
               runner.progress = 0
               runner.positionX = runner.startX
               runner.positionY = runner.startY
               runner.simulation = null
               runner.hasFinished = false
               runner.lastKnownRank = 0
               runner.overtakingUntil = 0
               runner.image.setPosition(runner.positionX, runner.positionY)
               runner.image.setRotation(0)
               this.setRunnerAnimation(runner, 'idle', true)
          })
          this.setPhase('setup')
          this.callbacks?.onCountdown('')
     }

     update(_time: number, delta: number) {
          const seconds = delta / 1000
          if (this.phase === 'countdown') {
               const audioTime = this.callbacks?.getCountdownAudioTime?.() ?? null
               if (audioTime !== null) this.countdownElapsed = audioTime
               else this.countdownElapsed += seconds

               if (this.countdownElapsed >= COUNTDOWN_T_GO) {
                    this.countdownLabel = 'GO!'
                    this.goBannerRemaining = COUNTDOWN_GO_BANNER_DURATION
                    this.callbacks?.onCountdown('GO!')
                    this.setPhase('racing')
               } else {
                    const nextLabel = this.countdownElapsed < COUNTDOWN_T3
                         ? ''
                         : this.countdownElapsed < COUNTDOWN_T2
                              ? '3'
                              : this.countdownElapsed < COUNTDOWN_T1
                                   ? '2'
                                   : '1'
                    if (nextLabel !== this.countdownLabel) {
                         this.countdownLabel = nextLabel
                         this.callbacks?.onCountdown(nextLabel)
                    }
               }
          } else if (this.goBannerRemaining > 0) {
               this.goBannerRemaining -= seconds
               if (this.goBannerRemaining <= 0) {
                    this.goBannerRemaining = 0
                    this.countdownLabel = ''
                    this.callbacks?.onCountdown('')
               }
          }

          if (this.phase === 'racing' && this.raceOptions) {
               this.updateRacePositions(seconds * this.raceOptions.speed)
               if (this.raceEngine?.isComplete()) this.finishRace()
          }

          this.updateRunnerAnimations(seconds)
          this.animateRunners(seconds)
          this.updateConfetti(seconds)

          let leaderProgress = 0
          for (const runner of this.runners) {
               if (runner.progress > leaderProgress) leaderProgress = runner.progress
          }
          this.trackRenderer?.update({
               phase: this.phase,
               countdownLabel: this.countdownLabel,
               leaderProgress,
               deltaSeconds: seconds,
          })
     }

     private setPhase(phase: RacePhase) {
          this.phase = phase
          if (phase === 'setup') this.runners.forEach((runner) => this.setRunnerAnimation(runner, 'idle'))
          if (phase === 'countdown') this.runners.forEach((runner) => this.setRunnerAnimation(runner, 'idle'))
          if (phase === 'racing') this.runners.forEach((runner) => this.setRunnerAnimation(runner, 'run'))
          this.callbacks?.onPhaseChange(phase)
     }

     private setRunnerAnimation(runner: Runner, state: CharacterAnimationState, restart = false) {
          if (!restart && runner.animationState === state) return
          runner.animationState = state
          runner.animationElapsed = 0
          runner.animationFrame = -1
          this.setRunnerFrame(runner, 0)
     }

     private setRunnerFrame(runner: Runner, frameIndex: number) {
          if (runner.animationFrame === frameIndex) return
          const textureKey = `${runner.racer.characterId}-${runner.animationState}-${frameIndex}`
          if (!this.textures.exists(textureKey)) return
          runner.image.setTexture(textureKey)
          runner.image.setDisplaySize(this.racerSize, this.racerSize)
          runner.baseScaleX = runner.image.scaleX
          runner.baseScaleY = runner.image.scaleY
          runner.animationFrame = frameIndex
     }

     private getRunnerX(runner: Runner, progress: number) {
          const finishX = this.finishLineX - this.racerSize * 0.45
          return runner.startX + (finishX - runner.startX) * progress
     }

     private getLateralBounds() {
          return {
               minimum: this.trackTop + 66,
               maximum: this.trackHeight - 54,
          }
     }

     private getRunnerY(lateralOffset: number) {
          const { minimum, maximum } = this.getLateralBounds()
          return minimum + (Phaser.Math.Clamp(lateralOffset, -1, 1) + 1) * 0.5 * (maximum - minimum)
     }

     private rebuildRunners() {
          const simulationById = new Map(this.raceEngine?.getRacers().map((state) => [state.racer.id, state]) ?? [])
          const lateralOffsets = Array.from(
               { length: this.racers.length },
               (_, index) => ((index + this.random()) / this.racers.length) * 2 - 1,
          )
          for (let index = lateralOffsets.length - 1; index > 0; index -= 1) {
               const swapIndex = Math.floor(this.random() * (index + 1))
               ;[lateralOffsets[index], lateralOffsets[swapIndex]] = [lateralOffsets[swapIndex], lateralOffsets[index]]
          }
          this.racers.forEach((racer, index) => {
               const simulation = simulationById.get(racer.id)
               if (simulation) {
                    simulation.position.lateralOffset = lateralOffsets[index]
                    simulation.position.lateralVelocity = 0
               }
          })
          this.runners.forEach(({ image, label, numberLabel }) => {
               image.destroy()
               label.destroy()
               numberLabel.destroy()
          })
          this.boostTrailRenderer?.reset()
          this.runners = this.racers.map((racer, index) => {
               const character = getCharacter(racer.characterId)
               const startX = this.startRunnerX
               const simulation = simulationById.get(racer.id) ?? null
               const startY = simulation
                    ? this.getRunnerY(simulation.position.lateralOffset)
                    : this.getRunnerY(lateralOffsets[index])
               const image = this.add.sprite(startX, startY, `${character.id}-idle-0`)
                    .setDisplaySize(this.racerSize, this.racerSize)
                    .setDepth(4 + startY / 1000)
                    .setOrigin(0.5, 0.72)
               const label = this.add.text(startX, startY - this.racerSize * 0.48, racer.name, {
                    fontFamily: '"Segoe UI", Tahoma, Arial, sans-serif',
                    fontSize: '12.5px',
                    fontStyle: 'bold',
                    color: '#f2f9ff',
                    backgroundColor: '#092452',
                    padding: { left: 8, right: 8, top: 3, bottom: 3 },
               }).setOrigin(0.5, 0.5).setDepth(7)
               const numberLabel = this.add.text(startX, startY - this.racerSize * 0.56, String(index + 1), {
                    fontFamily: '"Segoe UI", Tahoma, Arial, sans-serif',
                    fontSize: '11px',
                    fontStyle: 'bold',
                    color: '#0d2b57',
                    backgroundColor: '#ffea8a',
                    padding: { left: 6, right: 6, top: 2, bottom: 2 },
               }).setOrigin(0.5).setDepth(8).setVisible(this.showNumbers)
               label.setVisible(this.showNames)
               return {
                    racer,
                    image,
                    label,
                    numberLabel,
                    simulation,
                    baseScaleX: image.scaleX,
                    baseScaleY: image.scaleY,
                    positionX: startX,
                    positionY: startY,
                    startX,
                    startY,
                    progress: 0,
                    wobble: this.random() * Math.PI * 2,
                    animationRate: 0.82 + this.random() * 0.38,
                    lastKnownRank: index,
                    overtakingUntil: 0,
                    hasFinished: false,
                    animationState: 'idle',
                    animationElapsed: 0,
                    animationFrame: 0,
               }
          })
          this.runnersById = new Map(this.runners.map((runner) => [runner.racer.id, runner]))
          this.setDisplayOptions(this.showNames, this.showNumbers)
     }

     private redrawTrack() {
          this.trackRenderer?.refresh()
     }

     private updateRacePositions(deltaSeconds: number) {
          if (!this.raceEngine) return
          this.raceEngine.advance(deltaSeconds)
          this.raceElapsed = this.raceEngine.getElapsedTime()
          const rankings = this.raceEngine.getRankings()
          const rankById = new Map(rankings.map((state, index) => [state.racer.id, index]))
          const statesById = new Map(this.raceEngine.getRacers().map((state) => [state.racer.id, state]))
          this.updateRaceLabels(rankings)

          this.runners.forEach((runner) => {
               const simulation = statesById.get(runner.racer.id)
               if (!simulation) return
               runner.simulation = simulation
               runner.progress = simulation.position.progress
               runner.positionX = this.getRunnerX(runner, simulation.position.progress)
               const rank = rankById.get(runner.racer.id) ?? runner.lastKnownRank
               if (rank < runner.lastKnownRank && this.raceElapsed > 0.25) {
                    runner.overtakingUntil = this.raceClock + 0.75
               }
               runner.lastKnownRank = rank
               if (simulation.finished && !runner.hasFinished) {
                    runner.hasFinished = true
                    this.setRunnerAnimation(runner, 'win', true)
               }
          })
     }

     private updateRaceLabels(rankings: RacerRaceState[]) {
          const visibleNumbers = new Set<string>()
          const visibleNames = new Set<string>()
          if (this.runners.length > 12) {
               const numberLabelY: number[] = []
               const nameLabelY: number[] = []
               for (const state of rankings) {
                    const runner = this.runnersById.get(state.racer.id)
                    if (!runner) continue
                    if (visibleNumbers.size < 10
                         && !numberLabelY.some((position) => Math.abs(position - runner.positionY) < 30)) {
                         visibleNumbers.add(state.racer.id)
                         numberLabelY.push(runner.positionY)
                    }
                    if (visibleNames.size < 6
                         && !nameLabelY.some((position) => Math.abs(position - runner.positionY) < 42)) {
                         visibleNames.add(state.racer.id)
                         nameLabelY.push(runner.positionY)
                    }
                    if (visibleNumbers.size >= 10 && visibleNames.size >= 6) break
               }
          }

          this.runners.forEach((runner) => {
               runner.numberLabel.setVisible(this.showNumbers && (
                    this.runners.length <= 12 || visibleNumbers.has(runner.racer.id)
               ))
               runner.label.setVisible(this.showNames && (
                    this.runners.length <= 12 || visibleNames.has(runner.racer.id)
               ))
          })
     }

     private updateRunnerAnimations(seconds: number) {
          if (this.phase === 'paused') return
          this.runners.forEach((runner) => {
               const animation = getCharacter(runner.racer.characterId).animations[runner.animationState]
               const velocityRatio = runner.simulation
                    ? Phaser.Math.Clamp(runner.simulation.position.velocity / runner.simulation.performance.maxSpeed, 0, 1.5)
                    : 0
               const playbackSpeed = this.phase === 'racing'
                    ? (0.62 + velocityRatio * 0.64)
                         * runner.animationRate
                         * (this.raceOptions?.speed ?? 1)
                    : runner.animationRate
               runner.animationElapsed += seconds * playbackSpeed
               const elapsedFrames = Math.floor(runner.animationElapsed * animation.frameRate)
               const frameIndex = animation.loop
                    ? elapsedFrames % animation.frames.length
                    : Math.min(elapsedFrames, animation.frames.length - 1)
               this.setRunnerFrame(runner, frameIndex)
          })
     }

     private animateRunners(seconds: number) {
          const racing = this.phase === 'racing'
          const running = racing
          const frozen = this.phase === 'paused' || this.phase === 'finished'
          const simSeconds = racing && this.raceOptions ? seconds * this.raceOptions.speed : seconds
          if (!frozen) this.raceClock += racing && this.raceOptions ? simSeconds : seconds * 0.45
          this.updateLateralSeparation(racing && this.raceOptions ? simSeconds : 0)

          const shadows = this.shadowGraphics
          shadows?.clear()
          const detailedShadows = this.runners.length <= 120
          const trailInputs: TrailRunnerInput[] = []

          this.runners.forEach((runner, index) => {
               const simulation = runner.simulation
               const racerFinished = simulation?.finished ?? false
               const racerFrozen = frozen || racerFinished
               const racerRunning = running && !racerFinished
               if (simulation) runner.positionY = this.getRunnerY(simulation.position.lateralOffset)
               const bounceHeight = racerRunning ? 4 + (simulation?.position.velocity ?? 0) / 40 : 1
               const bounce = racerFrozen ? 0 : Math.sin(this.raceClock * (racerRunning ? 14 : 3.2) + runner.wobble + index) * bounceHeight
               runner.image.setPosition(runner.positionX, runner.positionY + bounce)
               runner.image.setDepth(4 + runner.positionY / 1000)

               // Ground contact shadow beneath each racer for crisp 3D depth on the track
               if (shadows) {
                    const liftFactor = Phaser.Math.Clamp(1 - (-bounce) * 0.032, 0.78, 1.08)
                    const shadowY = runner.positionY + 17
                    if (detailedShadows) {
                         shadows.fillStyle(0x030c20, 0.22 * liftFactor)
                              .fillEllipse(runner.positionX - 2, shadowY, 54 * liftFactor, 15 * liftFactor)
                    }
                    shadows.fillStyle(0x020817, 0.42 * liftFactor)
                         .fillEllipse(runner.positionX - 2, shadowY, 38 * liftFactor, 10 * liftFactor)
               }

               const activeEvent = simulation?.activeEvent ?? null
               const velocityRatio = simulation
                    ? Phaser.Math.Clamp(simulation.position.velocity / simulation.performance.maxSpeed, 0, 1.5)
                    : 0

               trailInputs.push({
                    id: runner.racer.id,
                    x: runner.positionX,
                    y: runner.positionY,
                    bounce,
                    velocityRatio,
                    activeEvent,
                    isOvertaking: runner.overtakingUntil > this.raceClock,
                    isMoving: racerRunning,
                    isFrozen: racerFrozen,
                    wobble: runner.wobble,
               })

               runner.image.setRotation(racerFrozen ? 0 : Math.sin(this.raceClock * 3 + runner.wobble) * (racerRunning ? 0.08 : 0.012))
               const squash = racerFrozen ? 1 : 1 + Math.sin(this.raceClock * 9 + runner.wobble) * (racerRunning ? 0.065 : 0.007)
               runner.image.setScale(runner.baseScaleX * squash, runner.baseScaleY / squash)
               if (runner.label.visible) {
                    runner.label
                         .setPosition(runner.positionX, runner.positionY - this.racerSize * 0.48 + Math.sin(this.raceClock * 2 + index) * 0.5)
                         .setDepth(7 + runner.positionY / 1000)
               }
               if (runner.numberLabel.visible) {
                    runner.numberLabel
                         .setPosition(runner.positionX, runner.positionY - this.racerSize * 0.56)
                         .setDepth(8 + runner.positionY / 1000)
               }
          })

          this.boostTrailRenderer?.update(trailInputs, simSeconds, frozen)
     }

     private updateLateralSeparation(deltaSeconds: number) {
          if (deltaSeconds <= 0) return
          const step = Math.min(deltaSeconds, 0.05)
          const active = this.runners.filter((runner) => runner.simulation && !runner.simulation.finished)
          const runnerIndices = new Map(this.runners.map((runner, index) => [runner, index]))
          const cells = new Map<string, number[]>()
          const cellSize = 96
          const yByRunner = new Map<number, number>()

          active.forEach((runner) => {
               const simulation = runner.simulation
               if (!simulation) return
               const index = runnerIndices.get(runner)
               if (index === undefined) return
               const y = this.getRunnerY(simulation.position.lateralOffset)
               yByRunner.set(index, y)
               const cellX = Math.floor(runner.positionX / cellSize)
               const cellY = Math.floor(y / cellSize)
               const key = `${cellX}:${cellY}`
               const occupants = cells.get(key)
               if (occupants) occupants.push(index)
               else cells.set(key, [index])
          })

          const lateralForces = new Float32Array(this.runners.length)
          const desiredGapX = 104
          const desiredGapY = 100
          const maxNeighborChecks = 16
          active.forEach((runner) => {
               const index = runnerIndices.get(runner)
               if (index === undefined) return
               const currentY = yByRunner.get(index)
               if (currentY === undefined) return
               const cellX = Math.floor(runner.positionX / cellSize)
               const cellY = Math.floor(currentY / cellSize)
               let checks = 0
               for (let offsetX = -1; offsetX <= 1 && checks < maxNeighborChecks; offsetX += 1) {
                    for (let offsetY = -1; offsetY <= 1 && checks < maxNeighborChecks; offsetY += 1) {
                         const neighbors = cells.get(`${cellX + offsetX}:${cellY + offsetY}`)
                         if (!neighbors) continue
                         for (const otherIndex of neighbors) {
                              if (otherIndex <= index) continue
                              if (checks >= maxNeighborChecks) break
                              checks += 1
                              const other = this.runners[otherIndex]
                              const otherY = yByRunner.get(otherIndex)
                              if (otherY === undefined) continue
                              const gapX = other.positionX - runner.positionX
                              const gapY = currentY - otherY
                              if (Math.abs(gapX) >= desiredGapX || Math.abs(gapY) >= desiredGapY) continue
                              const overlapX = 1 - Math.abs(gapX) / desiredGapX
                              const overlapY = 1 - Math.abs(gapY) / desiredGapY
                              const direction = Math.abs(gapY) > 0.01
                                   ? Math.sign(gapY)
                                   : runner.wobble < other.wobble ? -1 : 1
                              const force = direction * overlapX * overlapY * 900
                              lateralForces[index] += force
                              lateralForces[otherIndex] -= force
                         }
                    }
               }
          })

          const { minimum, maximum } = this.getLateralBounds()
          const center = (minimum + maximum) / 2
          const halfSpan = (maximum - minimum) / 2
          active.forEach((runner) => {
               const simulation = runner.simulation
               if (!simulation) return
               const index = runnerIndices.get(runner)
               if (index === undefined) return
               const currentY = yByRunner.get(index)
               if (currentY === undefined) return
               const drift = Math.sin(this.raceClock * 0.62 + runner.wobble) * 12
               let velocity = simulation.position.lateralVelocity * halfSpan
               velocity += (lateralForces[index] + drift) * step
               velocity *= Math.exp(-3.8 * step)
               velocity = Phaser.Math.Clamp(velocity, -72, 72)
               let nextY = currentY + velocity * step
               if (nextY < minimum || nextY > maximum) {
                    nextY = Phaser.Math.Clamp(nextY, minimum, maximum)
                    velocity *= -0.22
               }
               simulation.position.lateralVelocity = velocity / halfSpan
               simulation.position.lateralOffset = Phaser.Math.Clamp((nextY - center) / halfSpan, -1, 1)
          })
     }

     private finishRace() {
          if (!this.raceOptions || !this.raceEngine) return
          const rankedRacers = this.raceEngine.getRankings()
          const results = rankedRacers.map((state, index) => ({
               ...state.racer,
               place: index + 1,
               finished: state.finished,
               finishTime: state.finishTimestamp ?? undefined,
               progress: state.position.progress,
          }))
          const winner = this.runners.find((runner) => runner.racer.id === results[0]?.id)
          if (winner) {
               this.runners.forEach((runner) => this.setRunnerAnimation(runner, runner === winner ? 'win' : 'idle', true))
          }
          if (this.raceOptions.confetti) this.launchConfetti()
          this.setPhase('finished')
          this.callbacks?.onWinner(results, this.winnerSeed)
     }

     private launchConfetti() {
          const colors = [0xff5b64, 0xffd24c, 0x38d9ff, 0x4ee094, 0xa88bff, 0xffffff]
          for (let index = 0; index < 140; index += 1) {
               const width = Phaser.Math.Between(6, 11)
               const height = Phaser.Math.Between(4, 7)
               const graphics = this.add.rectangle(
                    Phaser.Math.Between(scaleX(220), scaleX(1020)),
                    Phaser.Math.Between(-20, 40),
                    width,
                    height,
                    colors[index % colors.length],
                    1,
               ).setDepth(10)
               this.confettiPieces.push({
                    graphics,
                    velocityX: Phaser.Math.Between(-135, 135),
                    velocityY: Phaser.Math.Between(55, 185),
                    spin: Phaser.Math.Between(-200, 200),
                    flutterSpeed: 5 + Math.random() * 6,
                    flutterPhase: Math.random() * Math.PI * 2,
               })
          }
     }

     private updateConfetti(seconds: number) {
          this.confettiPieces = this.confettiPieces.filter((piece) => {
               piece.graphics.x += piece.velocityX * seconds
               piece.graphics.y += piece.velocityY * seconds
               piece.graphics.rotation += piece.spin * seconds * 0.014
               piece.flutterPhase += piece.flutterSpeed * seconds
               piece.graphics.scaleX = Math.cos(piece.flutterPhase)
               if (piece.graphics.y > this.trackHeight + 24) {
                    piece.graphics.destroy()
                    return false
               }
               return true
          })
     }

     private clearConfetti() {
          this.confettiPieces.forEach((piece) => piece.graphics.destroy())
          this.confettiPieces = []
     }
}
