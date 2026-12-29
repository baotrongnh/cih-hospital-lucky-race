import Phaser from 'phaser'
import type { CharacterAnimationState, RaceMode, RacePhase, RaceResult, Racer } from '../types'
import { CHARACTERS, getCharacter } from '../data/characters'
import {
     createRaceSeed,
     createSeededRandom,
     RaceEngine,
     type RacerRaceState,
} from './raceSimulation'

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
     trail: Phaser.GameObjects.Graphics
     trailVisible: boolean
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
     graphics: Phaser.GameObjects.Arc
     velocityX: number
     velocityY: number
     spin: number
}

export class RaceScene extends Phaser.Scene {
     private callbacks: RaceCallbacks | null = null
     private racers: Racer[] = []
     private runners: Runner[] = []
     private runnersById = new Map<string, Runner>()
     private trackGraphics!: Phaser.GameObjects.Graphics
     private ledGraphics!: Phaser.GameObjects.Graphics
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
     private ledClock = 0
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
          this.trackGraphics = this.add.graphics()
               .setScale(RACE_SCENE_WIDTH / DESIGN_WIDTH, 1)
               .setDepth(-10)
          this.ledGraphics = this.add.graphics()
               .setScale(RACE_SCENE_WIDTH / DESIGN_WIDTH, 1)
               .setDepth(1.5)
          this.scale.on(Phaser.Scale.Events.RESIZE, this.redrawTrack, this)
          this.redrawTrack()
          this.updateLedEffects()
          this.onReady(this)
     }

     setCallbacks(callbacks: RaceCallbacks) {
          this.callbacks = callbacks
     }

     setRacers(racers: Racer[]) {
          this.racers = racers
          this.rebuildRunners()
          const state = this.phase === 'racing' ? 'run' : 'idle'
          this.runners.forEach((runner) => this.setRunnerAnimation(runner, state, true))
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
          this.raceElapsed = 0
          this.countdownElapsed = 0
          this.goBannerRemaining = 0
          this.countdownLabel = ''
          this.rebuildRunners()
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
          this.runners.forEach((runner) => {
               runner.progress = 0
               runner.positionX = runner.startX
               runner.positionY = runner.startY
               runner.simulation = null
               runner.hasFinished = false
               runner.lastKnownRank = 0
               runner.image.setPosition(runner.positionX, runner.positionY)
               runner.image.setRotation(0)
               runner.trail.setVisible(false)
               runner.trailVisible = false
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
          this.ledClock += seconds * (this.phase === 'racing' ? 1.45 : this.phase === 'countdown' ? 1.85 : 1)
          this.updateLedEffects()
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
               minimum: this.trackTop + 56,
               maximum: this.trackHeight - 47,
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
          this.runners.forEach(({ image, trail, label, numberLabel }) => {
               image.destroy()
               trail.destroy()
               label.destroy()
               numberLabel.destroy()
          })
          this.runners = this.racers.map((racer, index) => {
               const character = getCharacter(racer.characterId)
               const startX = this.startRunnerX
               const simulation = simulationById.get(racer.id) ?? null
               const startY = simulation
                    ? this.getRunnerY(simulation.position.lateralOffset)
                    : this.getRunnerY(lateralOffsets[index])
               const trail = this.add.graphics()
                    .setDepth(3 + startY / 1000)
                    .setVisible(false)
               const image = this.add.sprite(startX, startY, `${character.id}-idle-0`)
                    .setDisplaySize(this.racerSize, this.racerSize)
                    .setDepth(4 + startY / 1000)
                    .setOrigin(0.5, 0.72)
               const label = this.add.text(startX, startY - this.racerSize * 0.48, racer.name, {
                    fontFamily: '"Segoe UI", Arial, sans-serif',
                    fontSize: '13px',
                    fontStyle: 'bold',
                    color: '#ffffff',
                    backgroundColor: '#0a2857',
                    padding: { left: 7, right: 7, top: 3, bottom: 3 },
               }).setOrigin(0.5, 0.5).setDepth(7)
               const numberLabel = this.add.text(startX, startY - this.racerSize * 0.56, String(index + 1), {
                    fontFamily: '"Segoe UI", Arial, sans-serif',
                    fontSize: '11px',
                    fontStyle: 'bold',
                    color: '#103665',
                    backgroundColor: '#fff2b0',
                    padding: { left: 5, right: 5, top: 2, bottom: 2 },
               }).setOrigin(0.5).setDepth(8).setVisible(this.showNumbers)
               label.setVisible(this.showNames)
               return {
                    racer,
                    image,
                    trail,
                    trailVisible: false,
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
          if (!this.trackGraphics) return
          this.drawPremiumTrack()
     }

     private drawPremiumTrack() {
          const graphics = this.trackGraphics
          const width = 1200
          const height = this.trackHeight
          const top = this.trackTop
          const boardX = 0
          const boardWidth = width
          const boardBottom = height - 14

          graphics.clear()
          this.children.list
               .filter((child) => child.getData('track-label'))
               .forEach((child) => child.destroy())

          // Stadium backdrop below horizon & radiant bright hospital sky above
          graphics.fillGradientStyle(0x092458, 0x0f3b85, 0x06183b, 0x092458, 1)
               .fillRect(0, 145, width, height - 145)
          graphics.fillGradientStyle(0x0d4298, 0x1a68c9, 0x6ac8f6, 0xc3f1ff, 1)
               .fillRect(0, 0, width, 152)

          // Central sunlit sky burst & light rays
          graphics.fillStyle(0x7be0ff, 0.2).fillCircle(600, 64, 240)
          graphics.fillStyle(0xffeaa2, 0.24).fillCircle(600, 56, 155)
          graphics.fillStyle(0xfff4c2, 0.34).fillCircle(600, 38, 86)
          graphics.fillStyle(0xdcf6ff, 0.14)
               .fillTriangle(600, 138, 195, 0, 355, 0)
               .fillTriangle(600, 138, 395, 0, 495, 0)
               .fillTriangle(600, 138, 530, 0, 575, 0)
               .fillTriangle(600, 138, 625, 0, 670, 0)
               .fillTriangle(600, 138, 705, 0, 805, 0)
               .fillTriangle(600, 138, 845, 0, 1005, 0)
          graphics.lineStyle(1.6, 0x9cf0ff, 0.35)
               .lineBetween(335, 112, 412, 24)
               .lineBetween(865, 112, 788, 24)
               .lineBetween(270, 38, 326, 8)
               .lineBetween(930, 38, 874, 8)

          // Soft sunlit clouds & sky sparkles
          graphics.fillStyle(0xffffff, 0.34)
               .fillCircle(122, 34, 16).fillCircle(144, 27, 23).fillCircle(170, 34, 17).fillCircle(190, 38, 13)
               .fillCircle(1010, 38, 13).fillCircle(1030, 34, 17).fillCircle(1056, 27, 23).fillCircle(1078, 34, 16)
          graphics.fillStyle(0xfff7c8, 0.65)
               .fillCircle(448, 22, 2.2)
               .fillCircle(518, 14, 1.8)
               .fillCircle(684, 15, 2)
               .fillCircle(752, 24, 2.2)
               .fillCircle(372, 92, 1.8)
               .fillCircle(828, 92, 1.8)

          // Distant hospital campus towers for depth
          const drawDistantTower = (x: number, y: number, w: number, h: number) => {
               graphics.fillGradientStyle(0xc5e9fb, 0xb2dcf5, 0x8cc3e6, 0x7cb5dc, 0.92)
                    .fillRoundedRect(x, y, w, h, 4)
               graphics.fillStyle(0xeaf8ff, 0.95).fillRect(x - 2, y - 3, w + 4, 4)
               graphics.fillStyle(0x5299cc, 0.45)
               for (let row = 0; row < 4; row += 1) {
                    graphics.fillRect(x + 6, y + 7 + row * 12, w - 12, 6)
               }
          }
          drawDistantTower(308, 72, 60, 74)
          drawDistantTower(832, 72, 60, 74)

          const drawTree = (x: number, y: number, scale: number) => {
               graphics.fillStyle(0x6e411f, 1).fillRoundedRect(x - 4 * scale, y - 12 * scale, 8 * scale, 22 * scale, 3)
               graphics.fillStyle(0x13744d, 1)
                    .fillCircle(x, y - 28 * scale, 21 * scale)
                    .fillCircle(x - 15 * scale, y - 18 * scale, 15 * scale)
                    .fillCircle(x + 15 * scale, y - 17 * scale, 15 * scale)
               graphics.fillStyle(0x28a35d, 1)
                    .fillCircle(x - 4 * scale, y - 30 * scale, 15 * scale)
                    .fillCircle(x + 9 * scale, y - 22 * scale, 12 * scale)
               graphics.fillStyle(0x7be05b, 0.9)
                    .fillCircle(x - 8 * scale, y - 35 * scale, 8 * scale)
                    .fillCircle(x + 6 * scale, y - 29 * scale, 6 * scale)
          }

          const drawBush = (x: number, y: number, scale: number) => {
               graphics.fillStyle(0x147a4d, 1)
                    .fillCircle(x - 10 * scale, y - 6 * scale, 10 * scale)
                    .fillCircle(x + 10 * scale, y - 6 * scale, 10 * scale)
                    .fillCircle(x, y - 10 * scale, 12 * scale)
               graphics.fillStyle(0x46c35f, 0.95)
                    .fillCircle(x - 4 * scale, y - 11 * scale, 6 * scale)
                    .fillCircle(x + 6 * scale, y - 9 * scale, 5 * scale)
          }

          const drawHospital = (side: 'left' | 'right', department: string, accent: number) => {
               const isLeft = side === 'left'
               const outerX = isLeft ? 16 : 1184
               const midX = isLeft ? 226 : 974
               const innerX = isLeft ? 338 : 862
               const outerTopY = 18
               const midTopY = 34
               const innerTopY = 54
               const baseY = 144

               graphics.fillStyle(0x0b3a6e, 0.22).fillPoints([
                    { x: outerX + (isLeft ? -3 : 3), y: outerTopY + 5 },
                    { x: midX, y: midTopY + 5 },
                    { x: innerX + (isLeft ? 3 : -3), y: innerTopY + 5 },
                    { x: innerX + (isLeft ? 3 : -3), y: baseY + 3 },
                    { x: outerX + (isLeft ? -3 : 3), y: baseY + 3 },
               ], true)

               graphics.fillGradientStyle(0x145a9e, 0x2684c8, 0x38a5e0, 0x6dd5f7, 1)
                    .fillPoints([
                         { x: midX, y: midTopY },
                         { x: innerX, y: innerTopY },
                         { x: innerX, y: baseY },
                         { x: midX, y: baseY },
                    ], true)

               const glassLowX = Math.min(midX, innerX)
               const glassHighX = Math.max(midX, innerX)
               const glassW = glassHighX - glassLowX
               const topAt = (px: number) => {
                    const t = (px - midX) / (innerX - midX)
                    return midTopY + (innerTopY - midTopY) * t
               }
               graphics.fillStyle(0xffe194, 0.22).fillPoints([
                    { x: glassLowX + glassW * 0.14, y: topAt(glassLowX + glassW * 0.14) + 18 },
                    { x: glassLowX + glassW * 0.56, y: topAt(glassLowX + glassW * 0.56) + 18 },
                    { x: glassLowX + glassW * 0.56, y: topAt(glassLowX + glassW * 0.56) + 46 },
                    { x: glassLowX + glassW * 0.14, y: topAt(glassLowX + glassW * 0.14) + 46 },
               ], true)
               graphics.fillStyle(0xffffff, 0.18).fillPoints([
                    { x: glassLowX + glassW * 0.12, y: topAt(glassLowX + glassW * 0.12) + 6 },
                    { x: glassLowX + glassW * 0.34, y: topAt(glassLowX + glassW * 0.34) + 6 },
                    { x: glassLowX + glassW * 0.62, y: baseY - 18 },
                    { x: glassLowX + glassW * 0.36, y: baseY - 18 },
               ], true)

               for (const ratio of [0.28, 0.54, 0.78]) {
                    const yMid = midTopY + (baseY - midTopY) * ratio
                    const yInner = innerTopY + (baseY - innerTopY) * ratio
                    graphics.lineStyle(3.2, 0xe9f7ff, 0.92).lineBetween(midX, yMid, innerX, yInner)
                    graphics.lineStyle(1.2, 0x0f4980, 0.45).lineBetween(midX, yMid + 2, innerX, yInner + 2)
               }
               for (let bay = 1; bay <= 4; bay += 1) {
                    const t = bay / 5
                    const bx = midX + (innerX - midX) * t
                    const byTop = midTopY + (innerTopY - midTopY) * t
                    graphics.lineStyle(1.5, 0x9be2fa, 0.7).lineBetween(bx, byTop, bx, baseY)
               }

               graphics.fillStyle(0xffffff, 0.98).fillPoints([
                    { x: midX, y: midTopY - 4 },
                    { x: innerX + (isLeft ? 3 : -3), y: innerTopY - 3 },
                    { x: innerX + (isLeft ? 3 : -3), y: innerTopY + 3 },
                    { x: midX, y: midTopY + 4 },
               ], true)
               graphics.fillStyle(0x2893d1, 1).fillPoints([
                    { x: midX, y: midTopY + 4 },
                    { x: innerX, y: innerTopY + 3 },
                    { x: innerX, y: innerTopY + 6 },
                    { x: midX, y: midTopY + 7 },
               ], true)
               graphics.fillStyle(0x0f3f72, 0.85).fillRect(glassLowX + 6, baseY - 18, glassW - 12, 18)
               graphics.fillStyle(0x88e3ff, 0.45).fillRect(glassLowX + 10, baseY - 14, glassW - 20, 10)
               graphics.fillStyle(0xffffff, 0.95).fillRect(glassLowX + 2, baseY - 21, glassW - 4, 3)

               graphics.fillGradientStyle(0xffffff, 0xf3faff, 0xdfeffa, 0xcce4f5, 1)
                    .fillPoints([
                         { x: outerX, y: outerTopY },
                         { x: midX, y: midTopY },
                         { x: midX, y: baseY },
                         { x: outerX, y: baseY },
                    ], true)
               graphics.fillStyle(0x2a97d4, 1).fillPoints([
                    { x: outerX, y: outerTopY - 4 },
                    { x: midX + (isLeft ? 2 : -2), y: midTopY - 4 },
                    { x: midX + (isLeft ? 2 : -2), y: midTopY + 5 },
                    { x: outerX, y: outerTopY + 6 },
               ], true)
               graphics.fillStyle(0x8be2ff, 0.9).fillPoints([
                    { x: outerX, y: outerTopY - 4 },
                    { x: midX + (isLeft ? 2 : -2), y: midTopY - 4 },
                    { x: midX + (isLeft ? 2 : -2), y: midTopY - 1 },
                    { x: outerX, y: outerTopY - 1 },
               ], true)
               graphics.lineStyle(2, 0xb8d8ee, 0.9).lineBetween(midX, midTopY, midX, baseY)
               graphics.fillStyle(0x134e86, 1).fillRect(Math.min(outerX, midX), baseY - 9, Math.abs(midX - outerX), 9)

               const panelX = isLeft ? 26 : 984
               const panelY = 42
               const panelWidth = 190
               const panelHeight = 76
               const iconX = panelX + 31
               const iconY = panelY + panelHeight / 2
               graphics.fillStyle(0x11497d, 0.16).fillRoundedRect(panelX + 2, panelY + 3, panelWidth, panelHeight, 10)
               graphics.fillStyle(0xffffff, 0.99).fillRoundedRect(panelX, panelY, panelWidth, panelHeight, 10)
               graphics.lineStyle(2.2, accent, 0.92).strokeRoundedRect(panelX, panelY, panelWidth, panelHeight, 10)
               graphics.fillStyle(accent, 0.1).fillRoundedRect(panelX + 4, panelY + 4, panelWidth - 8, 9, 5)

               if (this.textures.exists('hospital-dept-logo')) {
                    const logoTexture = this.textures.get('hospital-dept-logo').getSourceImage() as HTMLImageElement
                    const maxLogoW = 48
                    const maxLogoH = 44
                    const aspect = logoTexture.height > 0 ? logoTexture.width / logoTexture.height : 1
                    const logoW = aspect >= maxLogoW / maxLogoH ? maxLogoW : maxLogoH * aspect
                    const logoH = logoW / aspect
                    this.add.image(scaleX(iconX), iconY + 1, 'hospital-dept-logo')
                         .setDisplaySize(logoW, logoH)
                         .setDepth(1)
                         .setData('track-label', true)
               }

               this.add.text(scaleX(panelX + 54 + (panelWidth - 58) / 2), iconY, department, {
                    fontFamily: '"Segoe UI", Arial, sans-serif',
                    fontSize: department.split('\n').length >= 3 ? '10.5px' : '12px',
                    fontStyle: 'bold',
                    color: '#12385c',
                    align: 'center',
                    lineSpacing: 2,
               }).setOrigin(0.5).setDepth(1).setData('track-label', true)
          }

          drawHospital('left', 'ĐƠN NGUYÊN\nTHẨM MỸ &\nY HỌC TÁI TẠO', 0x159c85)
          drawHospital('right', 'KHOA GÂY MÊ\nHỒI SỨC', 0x2167a2)

          drawTree(15, 145, 0.85)
          drawTree(1185, 145, 0.85)
          drawTree(348, 145, 0.56)
          drawTree(852, 145, 0.56)
          drawBush(58, 145, 0.85)
          drawBush(204, 145, 0.75)
          drawBush(296, 145, 0.65)
          drawBush(904, 145, 0.65)
          drawBush(996, 145, 0.75)
          drawBush(1142, 145, 0.85)

          graphics.fillStyle(0x167d47, 0.96)
               .fillCircle(6, 8, 22).fillCircle(26, 4, 16).fillCircle(4, 28, 14)
               .fillCircle(1194, 8, 22).fillCircle(1174, 4, 16).fillCircle(1196, 28, 14)
          graphics.fillStyle(0x52c44e, 0.92)
               .fillCircle(14, 10, 12).fillCircle(30, 6, 9)
               .fillCircle(1186, 10, 12).fillCircle(1170, 6, 9)

          // Waving checkered racing flags beside center emblem
          const drawCheckeredFlag = (anchorX: number, dir: -1 | 1) => {
               const poleTopY = 20
               const poleBottomY = 74
               const poleTipX = anchorX + dir * 46
               graphics.lineStyle(2.5, 0xffd457, 1).lineBetween(anchorX, poleBottomY, poleTipX, poleTopY)
               graphics.fillStyle(0xfff1a8, 1).fillCircle(poleTipX, poleTopY, 3)

               const cols = 4
               const rows = 3
               const cellW = 11
               const cellH = 9
               for (let row = 0; row < rows; row += 1) {
                    for (let col = 0; col < cols; col += 1) {
                         const x0 = poleTipX + dir * (-col * cellW)
                         const x1 = poleTipX + dir * (-(col + 1) * cellW)
                         const wave0 = Math.sin(col * 0.9) * 3
                         const wave1 = Math.sin((col + 1) * 0.9) * 3
                         const y0 = poleTopY + 3 + row * cellH + wave0
                         const y1 = poleTopY + 3 + row * cellH + wave1
                         graphics.fillStyle((row + col) % 2 === 0 ? 0xf8fcff : 0x10274d, 1)
                              .fillPoints([
                                   { x: x0, y: y0 },
                                   { x: x1, y: y1 },
                                   { x: x1, y: y1 + cellH },
                                   { x: x0, y: y0 + cellH },
                              ], true)
                    }
               }
          }
          drawCheckeredFlag(368, -1)
          drawCheckeredFlag(832, 1)

          // Center event plaque & ribbon
          graphics.fillStyle(0x0c2c60, 0.28).fillRoundedRect(365, 16, 470, 101, 17)
          graphics.fillStyle(0xffd457, 1).fillRoundedRect(359, 10, 482, 102, 17)
          graphics.fillGradientStyle(0x18539b, 0x0e3b7a, 0x0b326a, 0x08285b, 1)
               .fillRoundedRect(365, 16, 470, 89, 14)
          graphics.lineStyle(2, 0xffffff, 0.72).strokeRoundedRect(371, 22, 458, 77, 10)
          graphics.fillStyle(0xe94c59, 1).fillRoundedRect(397, 81, 406, 22, 9)
          graphics.fillStyle(0xffd454, 0.82).fillRoundedRect(404, 84, 392, 2, 1)

          this.add.text(scaleX(600), 48, 'ĐƯỜNG ĐUA MAY MẮN', {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '28px',
               fontStyle: 'bold',
               color: '#fff2b0',
               stroke: '#7b3b20',
               strokeThickness: 7,
               shadow: { color: '#061d49', blur: 4, fill: true, offsetY: 3 },
          }).setOrigin(0.5).setDepth(2).setData('track-label', true)
          this.add.text(scaleX(600), 91, 'CHUNG MỘT HÀNH TRÌNH · VỮNG BƯỚC TƯƠNG LAI', {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '10px',
               fontStyle: 'bold',
               color: '#ffffff',
               stroke: '#9e2937',
               strokeThickness: 3,
               letterSpacing: 0.6,
          }).setOrigin(0.5).setDepth(2).setData('track-label', true)

          // Centered racer counter pill cleanly below center ribbon
          graphics.fillStyle(0x09356e, 0.94).fillRoundedRect(499, 117, 202, 24, 12)
          graphics.lineStyle(1.5, 0xffd15a, 1).strokeRoundedRect(499, 117, 202, 24, 12)
          this.add.text(scaleX(600), 129, `TỔNG SỐ ${this.racers.length} TAY ĐUA`, {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '10px',
               fontStyle: 'bold',
               color: '#fff4bd',
               letterSpacing: 0.7,
          }).setOrigin(0.5).setDepth(2).setData('track-label', true)

          // Dark cyber track housing & surface extending full edge-to-edge width
          graphics.fillStyle(0x041434, 0.52).fillRect(boardX, top + 6, boardWidth, boardBottom - top)
          graphics.fillGradientStyle(0x0a214a, 0x102c5e, 0x061430, 0x091d42, 1)
               .fillRect(boardX, top - 3, boardWidth, boardBottom - top + 4)

          const surfaceX = 8
          const surfaceY = top + 12
          const surfaceWidth = width - surfaceX * 2
          const surfaceHeight = boardBottom - surfaceY - 16
          graphics.fillGradientStyle(0x13325f, 0x112b52, 0x091833, 0x0d2247, 1)
               .fillRoundedRect(surfaceX, surfaceY, surfaceWidth, surfaceHeight, 10)
          graphics.lineStyle(1.5, 0x55d8ff, 0.42).strokeRoundedRect(surfaceX + 1, surfaceY + 1, surfaceWidth - 2, surfaceHeight - 2, 9)

          const surfaceTop = surfaceY + 8
          const surfaceBottom = surfaceY + surfaceHeight - 8
          const sceneScale = RACE_SCENE_WIDTH / DESIGN_WIDTH
          const startLine = this.startLineX / sceneScale
          const finishLine = this.finishLineX / sceneScale
          const horizonY = (surfaceTop + surfaceBottom) / 2

          // Subtle medical '+' watermark accents on track surface
          const drawTrackCross = (cx: number, cy: number) => {
               graphics.fillStyle(0x52d8ff, 0.09)
                    .fillRect(cx - 10, cy - 3, 20, 6)
                    .fillRect(cx - 3, cy - 10, 6, 20)
          }
          drawTrackCross(380, surfaceTop + 34)
          drawTrackCross(665, surfaceTop + 34)
          drawTrackCross(665, surfaceBottom - 36)

          // Perspective track guidelines converging toward the finish gate
          const laneOriginX = startLine + 12
          graphics.fillStyle(0x49d6ff, 0.05).fillTriangle(
               laneOriginX, surfaceTop,
               finishLine - 14, horizonY,
               laneOriginX, surfaceBottom,
          )
          for (let index = 0; index <= 8; index += 1) {
               const startY = surfaceTop + 12 + ((surfaceBottom - surfaceTop - 24) * index) / 8
               const finishY = horizonY + (startY - horizonY) * 0.14
               if (index === 4) {
                    for (let seg = 0; seg < 24; seg += 1) {
                         if (seg % 2 === 0) {
                              const t0 = seg / 24
                              const t1 = (seg + 0.72) / 24
                              const x0 = laneOriginX + (finishLine - 22 - laneOriginX) * t0
                              const x1 = laneOriginX + (finishLine - 22 - laneOriginX) * t1
                              graphics.lineStyle(2, 0xcceeff, 0.28).lineBetween(x0, horizonY, x1, horizonY)
                         }
                    }
               } else {
                    graphics.lineStyle(1.1, index % 2 === 0 ? 0x62dfff : 0x74b8ff, 0.18)
                         .lineBetween(laneOriginX, startY, finishLine - 14, finishY)
               }
          }

          // Bold, high-contrast Start Line Strip (gold & white racing stripes + glowing rails + START arch)
          const startStripWidth = 20
          const startStripX = startLine - startStripWidth / 2
          const startStripH = surfaceBottom - surfaceTop
          // Subtle warm staging bay highlight behind start line
          graphics.fillStyle(0x164b80, 0.32).fillRect(surfaceX + 2, surfaceTop, startStripX - surfaceX - 2, startStripH)
          // Crisp dark outline backing
          graphics.fillStyle(0x091f45, 0.96).fillRect(startStripX - 2, surfaceTop, startStripWidth + 4, startStripH)
          // Clean bold alternating gold & bright white blocks across full track height
          const startStripeHeight = 14
          const startRows = Math.ceil(startStripH / startStripeHeight)
          for (let row = 0; row < startRows; row += 1) {
               const sy = surfaceTop + row * startStripeHeight
               const sh = Math.min(startStripeHeight, surfaceBottom - sy)
               const isGold = row % 2 === 0
               graphics.fillStyle(isGold ? 0xffd84d : 0xf4fbff, 1).fillRect(startStripX, sy, startStripWidth / 2, sh)
               graphics.fillStyle(isGold ? 0xf4fbff : 0xffd84d, 1).fillRect(startStripX + startStripWidth / 2, sy, startStripWidth / 2, sh)
          }
          // Solid outer gold (left) & cyan (right) start line borders
          graphics.lineStyle(2.5, 0xffd44d, 0.98).lineBetween(startStripX - 2, surfaceTop, startStripX - 2, surfaceBottom)
          graphics.lineStyle(2.5, 0x59ecff, 0.98).lineBetween(startStripX + startStripWidth + 2, surfaceTop, startStripX + startStripWidth + 2, surfaceBottom)

          // Top START gate plaque matching FINISH arch
          graphics.fillStyle(0x0b1f47, 0.96).fillRoundedRect(startLine - 36, surfaceTop - 28, 72, 22, 8)
          graphics.lineStyle(2, 0xffd44d, 0.96).strokeRoundedRect(startLine - 36, surfaceTop - 28, 72, 22, 8)
          this.add.text(scaleX(startLine), surfaceTop - 17, 'START', {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '12px',
               fontStyle: 'bold',
               color: '#ffe57a',
               stroke: '#102956',
               strokeThickness: 3,
               letterSpacing: 1.4,
          }).setOrigin(0.5).setDepth(3).setData('track-label', true)

          // Angled 3D-perspective Checkered Finish Strip & Gate Base
          const checkerSize = 11
          const finishWidth = checkerSize * 2
          graphics.fillStyle(0xf4fbff, 0.96).fillRect(finishLine - finishWidth / 2, surfaceTop, finishWidth, surfaceBottom - surfaceTop)
          for (let row = 0; row < Math.ceil((surfaceBottom - surfaceTop) / checkerSize); row += 1) {
               for (let column = 0; column < 2; column += 1) {
                    if ((row + column) % 2 === 0) {
                         graphics.fillStyle(0x0b2147, 1).fillRect(
                              finishLine - finishWidth / 2 + column * checkerSize,
                              surfaceTop + row * checkerSize,
                              checkerSize,
                              Math.min(checkerSize, surfaceBottom - (surfaceTop + row * checkerSize)),
                         )
                    }
               }
          }
          graphics.lineStyle(2, 0x59ecff, 0.85)
               .lineBetween(finishLine - finishWidth / 2 - 2, surfaceTop, finishLine - finishWidth / 2 - 2, surfaceBottom)
               .lineBetween(finishLine + finishWidth / 2 + 2, surfaceTop, finishLine + finishWidth / 2 + 2, surfaceBottom)

          // 3D Neon Finish Arch Plaque above finish strip
          graphics.fillStyle(0x0b1f47, 0.96).fillRoundedRect(finishLine - 42, surfaceTop - 28, 84, 22, 8)
          this.add.text(scaleX(finishLine), surfaceTop - 17, 'FINISH', {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '12px',
               fontStyle: 'bold',
               color: '#ffffff',
               stroke: '#1b50a8',
               strokeThickness: 3,
               letterSpacing: 1.4,
          }).setOrigin(0.5).setDepth(3).setData('track-label', true)

          // Bottom checkered stadium apron
          graphics.fillStyle(0xf2f8ff, 0.95).fillRect(0, height - 14, width, 14)
          const tileWidth = 22
          for (let x = 0; x < width; x += tileWidth) {
               if (Math.floor(x / tileWidth) % 2 === 0) {
                    graphics.fillStyle(0x0b1f4a, 1).fillRect(x, height - 14, tileWidth, 7)
                    graphics.fillStyle(0x0b1f4a, 1).fillRect(x + tileWidth / 2, height - 7, tileWidth / 2, 7)
               } else {
                    graphics.fillStyle(0x0b1f4a, 1).fillRect(x + tileWidth / 2, height - 14, tileWidth / 2, 7)
                    graphics.fillStyle(0x0b1f4a, 1).fillRect(x, height - 7, tileWidth / 2, 7)
               }
          }
     }

     private updateLedEffects() {
          if (!this.ledGraphics) return
          const graphics = this.ledGraphics
          const width = 1200
          const height = this.trackHeight
          const top = this.trackTop
          const boardBottom = height - 14
          const surfaceY = top + 12
          const surfaceHeight = boardBottom - surfaceY - 16
          const surfaceTop = surfaceY + 8
          const surfaceBottom = surfaceY + surfaceHeight - 8
          const sceneScale = RACE_SCENE_WIDTH / DESIGN_WIDTH
          const startLine = this.startLineX / sceneScale
          const finishLine = this.finishLineX / sceneScale
          const clock = this.ledClock

          graphics.clear()

          // 1. Continuous smooth flowing RGB LED tube around the full edge-to-edge track frame
          const rx0 = 4
          const ry0 = top + 1
          const rx1 = width - 4
          const ry1 = boardBottom - 4
          const cornerR = 10
          const perimeterPoints: { x: number; y: number }[] = []

          const pushLine = (ax: number, ay: number, bx: number, by: number, steps: number) => {
               for (let s = 0; s < steps; s += 1) {
                    const t = s / steps
                    perimeterPoints.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t })
               }
          }
          const pushArc = (cx: number, cy: number, a0: number, a1: number, steps: number) => {
               for (let s = 0; s < steps; s += 1) {
                    const a = a0 + (a1 - a0) * (s / steps)
                    perimeterPoints.push({ x: cx + Math.cos(a) * cornerR, y: cy + Math.sin(a) * cornerR })
               }
          }

          pushLine(rx0 + cornerR, ry0, rx1 - cornerR, ry0, 38)
          pushArc(rx1 - cornerR, ry0 + cornerR, -Math.PI / 2, 0, 5)
          pushLine(rx1, ry0 + cornerR, rx1, ry1 - cornerR, 14)
          pushArc(rx1 - cornerR, ry1 - cornerR, 0, Math.PI / 2, 5)
          pushLine(rx1 - cornerR, ry1, rx0 + cornerR, ry1, 38)
          pushArc(rx0 + cornerR, ry1 - cornerR, Math.PI / 2, Math.PI, 5)
          pushLine(rx0, ry1 - cornerR, rx0, ry0 + cornerR, 14)
          pushArc(rx0 + cornerR, ry0 + cornerR, Math.PI, Math.PI * 1.5, 5)

          const totalPts = perimeterPoints.length
          for (let i = 0; i < totalPts; i += 1) {
               const p0 = perimeterPoints[i]
               const p1 = perimeterPoints[(i + 1) % totalPts]
               const hue = ((i / totalPts - clock * 0.16) % 1 + 1) % 1
               const rgb = Phaser.Display.Color.HSVToRGB(hue, 0.9, 1) as Phaser.Types.Display.ColorObject
               const color = Phaser.Display.Color.GetColor(rgb.r, rgb.g, rgb.b)
               // Multi-layered dazzling outer bloom + vivid tube + bright plasma core
               graphics.lineStyle(22, color, 0.13).lineBetween(p0.x, p0.y, p1.x, p1.y)
               graphics.lineStyle(14, color, 0.25).lineBetween(p0.x, p0.y, p1.x, p1.y)
               graphics.lineStyle(6.4, color, 0.96).lineBetween(p0.x, p0.y, p1.x, p1.y)
               graphics.lineStyle(2.2, 0xffffff, 0.8).lineBetween(p0.x, p0.y, p1.x, p1.y)

               // Dreamy bloom flare orbs chasing along the LED rail
               if (i % 6 === 0) {
                    const pulse = 0.55 + 0.45 * Math.sin(clock * 5.5 + i * 0.45)
                    graphics.fillStyle(color, 0.22 * pulse).fillCircle(p0.x, p0.y, 13)
                    graphics.fillStyle(color, 0.42 * pulse).fillCircle(p0.x, p0.y, 6.5)
                    graphics.fillStyle(0xffffff, 0.88 * pulse).fillCircle(p0.x, p0.y, 2.4)
               }
          }

          // 2. Glowing Start Line pulse rails
          const startGlow = 0.24 + 0.1 * Math.sin(clock * 5.2)
          graphics.lineStyle(18, 0xffd44d, startGlow * 0.45).lineBetween(startLine, surfaceTop, startLine, surfaceBottom)
          graphics.lineStyle(8, 0xffd44d, startGlow).lineBetween(startLine - 12, surfaceTop, startLine - 12, surfaceBottom)
          graphics.lineStyle(8, 0x59ecff, startGlow).lineBetween(startLine + 12, surfaceTop, startLine + 12, surfaceBottom)
          graphics.lineStyle(10, 0xffd44d, 0.22).strokeRoundedRect(startLine - 38, surfaceTop - 30, 76, 26, 9)
          graphics.lineStyle(2.5, 0xffe47a, 0.85 + 0.15 * Math.sin(clock * 6)).strokeRoundedRect(startLine - 36, surfaceTop - 28, 72, 22, 8)

          // 3. Animated RGB/Neon chasing chevron groups (>>>>) inside the track & before finish
          const drawChevronGroup = (
               startX: number,
               y: number,
               count: number,
               dir: 1 | -1,
               hueOffset: number,
          ) => {
               for (let c = 0; c < count; c += 1) {
                    const cx = startX + c * 11
                    const wave = ((c - clock * 8 * dir) % count + count) % count
                    const alpha = Math.max(0.24, 1 - wave * 0.2)
                    const hue = ((hueOffset + c * 0.09 - clock * 0.22) % 1 + 1) % 1
                    const colObj = Phaser.Display.Color.HSVToRGB(hue, 0.88, 1) as Phaser.Types.Display.ColorObject
                    const col = Phaser.Display.Color.GetColor(colObj.r, colObj.g, colObj.b)
                    const tip = cx + 5 * dir
                    const tail = cx - 4 * dir
                    graphics.lineStyle(6.5, col, alpha * 0.28)
                         .lineBetween(tail, y - 6, tip, y)
                         .lineBetween(tail, y + 6, tip, y)
                    graphics.lineStyle(3.2, col, alpha)
                         .lineBetween(tail, y - 6, tip, y)
                         .lineBetween(tail, y + 6, tip, y)
                    graphics.lineStyle(1.2, 0xffffff, alpha * 0.72)
                         .lineBetween(tail, y - 6, tip, y)
                         .lineBetween(tail, y + 6, tip, y)
               }
          }

          // Launch chevrons just ahead of the start line (keeps staging area clean)
          drawChevronGroup(startLine + 24, surfaceTop + 68, 4, 1, 0.14)
          drawChevronGroup(startLine + 24, surfaceTop + 178, 4, 1, 0.52)
          drawChevronGroup(startLine + 24, surfaceTop + 286, 4, 1, 0.92)
          drawChevronGroup(startLine + 24, surfaceTop + 382, 4, 1, 0.52)

          // Mid-track & finish-approach RGB chevrons
          drawChevronGroup(290, surfaceTop + 112, 4, 1, 0.55)
          drawChevronGroup(754, surfaceTop + 46, 5, 1, 0.54)
          drawChevronGroup(754, surfaceBottom - 46, 5, 1, 0.54)
          drawChevronGroup(890, surfaceTop + 126, 4, -1, 0.84)
          drawChevronGroup(890, surfaceBottom - 26, 4, -1, 0.84)

          // 4. 3D Neon RGB Finish Arch & Dazzling Finish Line Glow
          const archShift = clock * 0.3
          const hueA = ((0.52 - archShift) % 1 + 1) % 1
          const hueB = ((0.84 - archShift) % 1 + 1) % 1
          const hueC = ((0.14 - archShift) % 1 + 1) % 1
          const colAObj = Phaser.Display.Color.HSVToRGB(hueA, 0.88, 1) as Phaser.Types.Display.ColorObject
          const colBObj = Phaser.Display.Color.HSVToRGB(hueB, 0.88, 1) as Phaser.Types.Display.ColorObject
          const colCObj = Phaser.Display.Color.HSVToRGB(hueC, 0.88, 1) as Phaser.Types.Display.ColorObject
          const colA = Phaser.Display.Color.GetColor(colAObj.r, colAObj.g, colAObj.b)
          const colB = Phaser.Display.Color.GetColor(colBObj.r, colBObj.g, colBObj.b)
          const colC = Phaser.Display.Color.GetColor(colCObj.r, colCObj.g, colCObj.b)

          // Dazzling finish beam & dual glowing RGB rails along finish strip
          const beamAlpha = (this.phase === 'racing' ? 0.28 : 0.19) + 0.08 * Math.sin(clock * 6)
          graphics.lineStyle(22, colA, beamAlpha * 0.65).lineBetween(finishLine, surfaceTop, finishLine, surfaceBottom)
          graphics.lineStyle(11, 0xffffff, beamAlpha * 0.45).lineBetween(finishLine, surfaceTop, finishLine, surfaceBottom)
          graphics.lineStyle(10, colA, 0.26).lineBetween(finishLine - 15, surfaceTop, finishLine - 15, surfaceBottom)
          graphics.lineStyle(4, colA, 0.96).lineBetween(finishLine - 15, surfaceTop, finishLine - 15, surfaceBottom)
          graphics.lineStyle(1.6, 0xffffff, 0.78).lineBetween(finishLine - 15, surfaceTop, finishLine - 15, surfaceBottom)
          graphics.lineStyle(10, colB, 0.26).lineBetween(finishLine + 15, surfaceTop, finishLine + 15, surfaceBottom)
          graphics.lineStyle(4, colB, 0.96).lineBetween(finishLine + 15, surfaceTop, finishLine + 15, surfaceBottom)
          graphics.lineStyle(1.6, 0xffffff, 0.78).lineBetween(finishLine + 15, surfaceTop, finishLine + 15, surfaceBottom)

          // Dazzling neon arch bridge around FINISH plaque
          graphics.lineStyle(16, colA, 0.2).strokeRoundedRect(finishLine - 48, surfaceTop - 32, 96, 30, 11)
          graphics.lineStyle(9, colA, 0.42).strokeRoundedRect(finishLine - 45, surfaceTop - 30, 90, 26, 9)
          graphics.lineStyle(4, colB, 0.98).strokeRoundedRect(finishLine - 42, surfaceTop - 28, 84, 22, 8)
          graphics.lineStyle(1.8, 0xffffff, 0.85).strokeRoundedRect(finishLine - 40, surfaceTop - 26, 80, 18, 6)
          graphics.lineStyle(1.6, colC, 0.92).strokeRoundedRect(finishLine - 38, surfaceTop - 24, 76, 14, 5)

          // Arch diagonal side spotlights & dreamy RGB flare orbs around finish gate
          graphics.fillStyle(colB, 0.14).fillTriangle(
               finishLine + 16, surfaceTop - 4,
               finishLine - 66, surfaceTop + 104,
               finishLine - 14, surfaceTop + 104,
          )
          graphics.fillStyle(colA, 0.14).fillTriangle(
               finishLine + 16, surfaceBottom + 4,
               finishLine - 66, surfaceBottom - 104,
               finishLine - 14, surfaceBottom - 104,
          )
          const sparkColors = [0x58f2ff, 0xff5bd6, 0xffe46b, 0x7bff9e]
          for (let sp = 0; sp < 10; sp += 1) {
               const sy = surfaceTop + 14 + ((surfaceBottom - surfaceTop - 28) * sp) / 9
               const sx = finishLine + 24 + Math.sin(clock * 3.5 + sp * 1.9) * 8
               const sa = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin(clock * 7 + sp * 1.4))
               const sc = sparkColors[sp % sparkColors.length]
               graphics.fillStyle(sc, sa * 0.24).fillCircle(sx, sy, 8.5)
               graphics.fillStyle(sc, sa * 0.72).fillCircle(sx, sy, 4)
               graphics.fillStyle(0xffffff, sa).fillCircle(sx, sy, 1.8)
          }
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
          if (!frozen) this.raceClock += seconds * (racing && this.raceOptions ? this.raceOptions.speed : running ? 1 : 0.45)
          this.updateLateralSeparation(racing && this.raceOptions ? seconds * this.raceOptions.speed : 0)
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
               const activeEvent = simulation?.activeEvent
               const velocityRatio = simulation
                    ? Phaser.Math.Clamp(simulation.position.velocity / simulation.performance.maxSpeed, 0, 1.5)
                    : 0
               const trailVisible = !racerFrozen && (
                    velocityRatio > 0.92
                    || activeEvent === 'burst'
                    || activeEvent === 'momentum'
                    || activeEvent === 'final-sprint'
                    || runner.overtakingUntil > this.raceClock
               )
               if (trailVisible !== runner.trailVisible) {
                    runner.trailVisible = trailVisible
                    runner.trail.setVisible(trailVisible)
               }
               if (trailVisible) {
                    const trailLength = 38 + velocityRatio * 40
                    const pulse = 0.82 + Math.sin(this.raceClock * 18 + runner.wobble) * 0.18
                    const boosted = activeEvent === 'final-sprint' || runner.overtakingUntil > this.raceClock
                    const trailGlow = boosted ? 0.42 : 0.32
                    runner.trail
                         .setPosition(runner.positionX, runner.positionY + bounce - 12)
                         .setDepth(3 + runner.positionY / 1000)
                         .clear()
                         .lineStyle(12, 0x28d9f4, trailGlow * pulse)
                         .lineBetween(-trailLength, -3, -12, -6)
                         .lineStyle(5, 0x6cecff, 0.82 * pulse)
                         .lineBetween(-trailLength, -3, -12, -6)
                         .lineStyle(2, 0xf3ffff, 0.98 * pulse)
                         .lineBetween(-trailLength + 5, -3, -17, -6)
                         .lineStyle(3, 0x91f5ff, 0.78 * pulse)
                         .lineBetween(-trailLength * 0.76, -17, -22, -8)
                         .lineStyle(1.5, 0xffffff, 0.92 * pulse)
                         .lineBetween(-trailLength * 0.76, -17, -25, -9)
                         .lineStyle(2.5, 0x43dff6, 0.72 * pulse)
                         .lineBetween(-trailLength * 0.62, 12, -21, 4)
               }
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
          const colors = [0xff5b64, 0xffc83d, 0x39b6d5, 0x74c994, 0x9a83ed]
          for (let index = 0; index < 130; index += 1) {
               const graphics = this.add.circle(
                    Phaser.Math.Between(scaleX(250), scaleX(950)),
                    Phaser.Math.Between(0, 45),
                    Phaser.Math.Between(3, 6),
                    colors[index % colors.length],
                    1,
               ).setDepth(8)
               this.confettiPieces.push({
                    graphics,
                    velocityX: Phaser.Math.Between(-120, 120),
                    velocityY: Phaser.Math.Between(45, 170),
                    spin: Phaser.Math.Between(-150, 150),
               })
          }
     }

     private updateConfetti(seconds: number) {
          this.confettiPieces = this.confettiPieces.filter((piece) => {
               piece.graphics.x += piece.velocityX * seconds
               piece.graphics.y += piece.velocityY * seconds
               piece.graphics.rotation += piece.spin * seconds * 0.01
               if (piece.graphics.y > this.trackHeight + 20) {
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