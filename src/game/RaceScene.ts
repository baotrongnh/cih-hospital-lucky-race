import Phaser from 'phaser'
import type { CharacterAnimationState, RaceMode, RacePhase, RaceResult, Racer } from '../types'
import { CHARACTERS, getCharacter } from '../data/characters'
import {
     createRaceSeed,
     createSeededRandom,
     RaceEngine,
     type RacerRaceState,
} from './raceSimulation'

export const RACE_SCENE_WIDTH = 1400
export const RACE_SCENE_HEIGHT = 620

const DESIGN_WIDTH = 1200
const scaleX = (value: number) => value * (RACE_SCENE_WIDTH / DESIGN_WIDTH)

export interface RaceCallbacks {
     onPhaseChange: (phase: RacePhase) => void
     onCountdown: (label: string) => void
     onWinner: (results: RaceResult[], seed: string) => void
     onSeed: (seed: string) => void
}

export interface StartRaceOptions {
     racers: Racer[]
     mode: RaceMode
     durationSeconds: number
     speed: number
     seed: string
     showNames: boolean
     showNumbers: boolean
     confetti: boolean
}

interface Runner {
     racer: Racer
     image: Phaser.GameObjects.Sprite
     trail: Phaser.GameObjects.Graphics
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
     private trackGraphics!: Phaser.GameObjects.Graphics
     private readonly startLineX = scaleX(132)
     private readonly finishLineX = scaleX(1138)
     private raceOptions: StartRaceOptions | null = null
     private raceEngine: RaceEngine | null = null
     private phase: RacePhase = 'setup'
     private countdownElapsed = 0
     private raceElapsed = 0
     private countdownLabel = ''
     private winnerSeed = ''
     private random = Math.random
     private raceClock = 0
     private confettiPieces: ConfettiPiece[] = []
     private readonly trackHeight = 620
     private readonly racerSize = 92
     private readonly trackTop = 150
     private readonly trackLeft = 28
     private readonly trackRight = 28
     private showNames = false
     private showNumbers = true

     constructor(onReady: (scene: RaceScene) => void) {
          super({ key: 'RaceScene' })
          this.onReady = onReady
     }

     private readonly onReady: (scene: RaceScene) => void

     preload() {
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
          this.scale.on(Phaser.Scale.Events.RESIZE, this.redrawTrack, this)
          this.redrawTrack()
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
                    const runnersById = new Map(this.runners.map((runner) => [runner.racer.id, runner]))
                    const labeledYPositions: number[] = []
                    for (const id of rankedIds) {
                         if (visibleNumbers.size >= 10) break
                         const runner = runnersById.get(id)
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
          })
          this.random = createSeededRandom(`${this.winnerSeed}-visual`)
          this.raceClock = 0
          this.callbacks?.onSeed(this.winnerSeed)

          this.clearConfetti()
          this.raceElapsed = 0
          this.countdownElapsed = 0
          this.countdownLabel = '3'
          this.rebuildRunners()
          this.setPhase('countdown')
          this.callbacks?.onCountdown('3')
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
               this.setRunnerAnimation(runner, 'idle', true)
          })
          this.setPhase('setup')
          this.callbacks?.onCountdown('')
     }

     update(_time: number, delta: number) {
          const seconds = delta / 1000
          if (this.phase === 'countdown') {
               this.countdownElapsed += seconds
               const nextLabel = this.countdownElapsed < 1
                    ? '3'
                    : this.countdownElapsed < 2
                         ? '2'
                         : this.countdownElapsed < 3
                              ? '1'
                              : 'GO!'
               if (nextLabel !== this.countdownLabel) {
                    this.countdownLabel = nextLabel
                    this.callbacks?.onCountdown(nextLabel)
               }
               if (this.countdownElapsed >= 3.65) {
                    this.setPhase('racing')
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
               minimum: this.trackTop + 43,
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
               const startX = this.startLineX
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
          const boardX = this.trackLeft - 7
          const boardWidth = width - boardX * 2
          const boardBottom = height - 14

          graphics.clear()
          this.children.list
               .filter((child) => child.getData('track-label'))
               .forEach((child) => child.destroy())

          graphics.fillGradientStyle(0x172b73, 0x3679bd, 0xb9e8f7, 0xf2fbff, 1)
               .fillRect(0, 0, width, height)
          graphics.fillStyle(0xffdf8b, 0.2).fillCircle(600, 72, 160)
          graphics.fillStyle(0xd5f3ff, 0.12)
               .fillTriangle(600, 142, 230, 0, 424, 0)
               .fillTriangle(600, 142, 438, 0, 532, 0)
               .fillTriangle(600, 142, 668, 0, 762, 0)
               .fillTriangle(600, 142, 776, 0, 970, 0)
          graphics.fillStyle(0xfff0a8, 0.3).fillCircle(600, 22, 88)
          graphics.fillStyle(0xffffff, 0.3)
               .fillCircle(88, 36, 16).fillCircle(107, 30, 22).fillCircle(132, 38, 17)
               .fillCircle(1074, 40, 15).fillCircle(1094, 33, 22).fillCircle(1118, 41, 16)

          const drawTree = (x: number, y: number, scale: number) => {
               graphics.fillStyle(0x875127, 1).fillRoundedRect(x - 4 * scale, y - 10 * scale, 8 * scale, 30 * scale, 3)
               graphics.fillStyle(0x198b61, 1)
                    .fillCircle(x, y - 32 * scale, 22 * scale)
                    .fillCircle(x - 15 * scale, y - 21 * scale, 16 * scale)
                    .fillCircle(x + 15 * scale, y - 20 * scale, 16 * scale)
               graphics.fillStyle(0x54bd75, 0.95)
                    .fillCircle(x - 7 * scale, y - 36 * scale, 9 * scale)
                    .fillCircle(x + 10 * scale, y - 25 * scale, 8 * scale)
          }

          const drawHospital = (
               x: number,
               y: number,
               buildingWidth: number,
               department: string,
               accent: number,
               icon: 'aesthetic' | 'anesthesia',
          ) => {
               graphics.fillStyle(0x1767a0, 0.22).fillRoundedRect(x - 4, y + 6, buildingWidth + 8, 74, 8)
               graphics.fillGradientStyle(0xffffff, 0xf2fbff, 0xd7f0fa, 0xc3e6f4, 1)
                    .fillRoundedRect(x, y, buildingWidth, 74, 8)
               graphics.fillStyle(0x3baddb, 1).fillRoundedRect(x, y, buildingWidth, 9, 5)
               graphics.fillStyle(0x2686b7, 1).fillRect(x + 7, y + 11, buildingWidth - 14, 2)
               graphics.fillStyle(0x75c9e6, 1)
                    .fillRoundedRect(x + 10, y + 21, 20, 17, 3)
                    .fillRoundedRect(x + 10, y + 46, 20, 16, 3)
                    .fillRoundedRect(x + buildingWidth - 30, y + 21, 20, 17, 3)
                    .fillRoundedRect(x + buildingWidth - 30, y + 46, 20, 16, 3)
               graphics.fillStyle(0xb6e9f4, 1)
                    .fillRoundedRect(x + 13, y + 23, 5, 13, 2)
                    .fillRoundedRect(x + buildingWidth - 27, y + 23, 5, 13, 2)
               graphics.fillStyle(0x12538a, 1).fillRoundedRect(x + 11, y + 65, buildingWidth - 22, 5, 2)

               const panelX = x + 36
               const panelY = y + 13
               const panelWidth = buildingWidth - 72
               const panelHeight = 49
               const iconX = panelX + 25
               const iconY = panelY + panelHeight / 2
               graphics.fillStyle(0x1767a0, 0.16).fillRoundedRect(panelX + 2, panelY + 3, panelWidth, panelHeight, 9)
               graphics.fillStyle(0xffffff, 0.98).fillRoundedRect(panelX, panelY, panelWidth, panelHeight, 9)
               graphics.lineStyle(2, accent, 0.9).strokeRoundedRect(panelX, panelY, panelWidth, panelHeight, 9)
               graphics.fillStyle(accent, 1).fillCircle(iconX, iconY, 17)
               graphics.lineStyle(1.8, 0xffffff, 1)
               if (icon === 'aesthetic') {
                    graphics.lineBetween(iconX - 5, iconY - 11, iconX + 3, iconY - 10)
                         .lineBetween(iconX + 3, iconY - 10, iconX + 8, iconY - 5)
                         .lineBetween(iconX + 8, iconY - 5, iconX + 6, iconY - 1)
                         .lineBetween(iconX + 6, iconY - 1, iconX + 10, iconY + 2)
                         .lineBetween(iconX + 10, iconY + 2, iconX + 5, iconY + 5)
                         .lineBetween(iconX + 5, iconY + 5, iconX + 4, iconY + 9)
                         .lineBetween(iconX + 4, iconY + 9, iconX - 3, iconY + 11)
                         .lineBetween(iconX - 3, iconY + 11, iconX - 8, iconY + 5)
                         .lineBetween(iconX - 8, iconY + 5, iconX - 8, iconY - 4)
                         .lineBetween(iconX - 8, iconY - 4, iconX - 5, iconY - 11)
                    graphics.fillStyle(0xffef9c, 1)
                         .fillTriangle(iconX - 11, iconY - 14, iconX - 8, iconY - 20, iconX - 5, iconY - 14)
                         .fillTriangle(iconX - 13, iconY - 12, iconX - 7, iconY - 9, iconX - 13, iconY - 6)
               } else {
                    graphics.lineStyle(1.8, 0xffffff, 1).strokeRoundedRect(iconX - 11, iconY - 9, 22, 17, 2)
                    graphics.lineBetween(iconX, iconY + 8, iconX, iconY + 12)
                         .lineBetween(iconX - 6, iconY + 12, iconX + 6, iconY + 12)
                         .lineBetween(iconX - 8, iconY, iconX - 4, iconY)
                         .lineBetween(iconX - 4, iconY, iconX - 1, iconY - 5)
                         .lineBetween(iconX - 1, iconY - 5, iconX + 2, iconY + 5)
                         .lineBetween(iconX + 2, iconY + 5, iconX + 5, iconY)
                         .lineBetween(iconX + 5, iconY, iconX + 8, iconY)
               }

               this.add.text(scaleX(panelX + 52 + (panelWidth - 58) / 2), iconY, department, {
                    fontFamily: '"Segoe UI", Arial, sans-serif',
                    fontSize: '12px',
                    fontStyle: 'bold',
                    color: '#17395e',
                    align: 'center',
                    lineSpacing: 1,
               }).setOrigin(0.5).setDepth(1).setData('track-label', true)
          }

          drawHospital(24, 52, 310, 'KHOA THẨM MỸ &\nY HỌC TÁI TẠO', 0x159c85, 'aesthetic')
          drawHospital(866, 52, 310, 'KHOA GÂY MÊ\nHỒI SỨC', 0x2167a2, 'anesthesia')
          drawTree(50, 138, 0.78)
          drawTree(1150, 138, 0.82)
          drawTree(348, 139, 0.48)
          drawTree(850, 139, 0.48)

          graphics.fillStyle(0x173b75, 0.22).fillRoundedRect(363, 25, 474, 103, 17)
          graphics.fillStyle(0xffd457, 1).fillRoundedRect(357, 19, 486, 104, 17)
          graphics.fillGradientStyle(0x174d91, 0x0d3977, 0x0b326a, 0x082b60, 1)
               .fillRoundedRect(363, 25, 474, 91, 14)
          graphics.lineStyle(2, 0xffffff, 0.68).strokeRoundedRect(369, 31, 462, 79, 10)
          graphics.fillStyle(0xe94c59, 1).fillRoundedRect(395, 91, 410, 22, 9)
          graphics.fillStyle(0xffd454, 0.78).fillRoundedRect(402, 94, 396, 2, 1)
          graphics.fillStyle(0xffffff, 1)
               .fillTriangle(363, 43, 329, 32, 349, 75)
               .fillTriangle(837, 43, 871, 32, 851, 75)
          graphics.fillStyle(0x12356e, 1)
               .fillTriangle(362, 48, 340, 42, 354, 72)
               .fillTriangle(838, 48, 860, 42, 846, 72)

          this.add.text(scaleX(600), 58, 'ĐƯỜNG ĐUA MAY MẮN', {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '28px',
               fontStyle: 'bold',
               color: '#fff2b0',
               stroke: '#7b3b20',
               strokeThickness: 7,
               shadow: { color: '#061d49', blur: 4, fill: true, offsetY: 3 },
          }).setOrigin(0.5).setDepth(2).setData('track-label', true)
          this.add.text(scaleX(600), 97, 'CHUNG MỘT HÀNH TRÌNH · VƯƠN BƯỚC TƯƠNG LAI', {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '10px',
               fontStyle: 'bold',
               color: '#ffffff',
               stroke: '#9e2937',
               strokeThickness: 3,
               letterSpacing: 0.6,
          }).setOrigin(0.5).setDepth(2).setData('track-label', true)
          graphics.fillStyle(0x0a3b78, 0.9).fillRoundedRect(968, 112, 202, 25, 12)
          graphics.lineStyle(1.5, 0xffd15a, 1).strokeRoundedRect(968, 112, 202, 25, 12)
          this.add.text(scaleX(1069), 124, `TỔNG SỐ ${this.racers.length} TAY ĐUA`, {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '10px',
               fontStyle: 'bold',
               color: '#fff4bd',
               letterSpacing: 0.7,
          }).setOrigin(0.5).setDepth(2).setData('track-label', true)

          graphics.fillStyle(0x062452, 0.36).fillRoundedRect(boardX + 2, top + 8, boardWidth, boardBottom - top, 24)
          graphics.fillStyle(0x00b8ed, 0.27).fillRoundedRect(boardX - 5, top - 7, boardWidth + 10, boardBottom - top + 13, 24)
          graphics.fillGradientStyle(0x102e5c, 0x173b6d, 0x07172f, 0x0b2444, 1)
               .fillRoundedRect(boardX, top - 3, boardWidth, boardBottom - top + 4, 21)
          graphics.lineStyle(11, 0x19c9ff, 0.2).strokeRoundedRect(boardX + 2, top - 1, boardWidth - 4, boardBottom - top, 18)
          graphics.lineStyle(3, 0x9befff, 0.9).strokeRoundedRect(boardX + 4, top + 1, boardWidth - 8, boardBottom - top - 4, 16)
          graphics.lineStyle(1.5, 0xffd45e, 0.78).strokeRoundedRect(boardX + 10, top + 7, boardWidth - 20, boardBottom - top - 16, 11)

          const surfaceX = this.trackLeft + 12
          const surfaceY = top + 12
          const surfaceWidth = width - surfaceX - this.trackRight - 12
          const surfaceHeight = boardBottom - surfaceY - 16
          graphics.fillStyle(0x042550, 0.32).fillRoundedRect(surfaceX - 3, surfaceY + 4, surfaceWidth + 6, surfaceHeight + 2, 20)
          graphics.fillGradientStyle(0x1c4777, 0x1a3e6c, 0x0b1c38, 0x102b4d, 1)
               .fillRoundedRect(surfaceX, surfaceY, surfaceWidth, surfaceHeight, 18)
          graphics.fillStyle(0x8bdfff, 0.07).fillRoundedRect(surfaceX + 4, surfaceY + 4, surfaceWidth - 8, surfaceHeight * 0.26, 15)
          graphics.lineStyle(2, 0x83dff5, 0.64).strokeRoundedRect(surfaceX + 1, surfaceY + 1, surfaceWidth - 2, surfaceHeight - 2, 17)

          for (let index = 0; index < 58; index += 1) {
               const dashX = surfaceX + 18 + ((index * 137) % (surfaceWidth - 88))
               const dashY = surfaceY + 18 + ((index * 71) % (surfaceHeight - 36))
               const dashLength = 14 + (index % 5) * 7
               graphics.lineStyle(index % 4 === 0 ? 1.5 : 1, index % 2 === 0 ? 0x8ceaff : 0xffffff, 0.12)
                    .lineBetween(dashX, dashY, dashX + dashLength, dashY)
          }

          const surfaceTop = surfaceY + 8
          const surfaceBottom = surfaceY + surfaceHeight - 8
          const sceneScale = RACE_SCENE_WIDTH / DESIGN_WIDTH
          const startLine = this.startLineX / sceneScale
          const finishLine = this.finishLineX / sceneScale
          const horizonY = (surfaceTop + surfaceBottom) / 2
          graphics.fillStyle(0x5edfff, 0.055).fillTriangle(
               surfaceX + 8, surfaceTop,
               finishLine - 14, horizonY,
               surfaceX + 8, surfaceBottom,
          )
          for (let index = 0; index <= 8; index += 1) {
               const startY = surfaceTop + 12 + ((surfaceBottom - surfaceTop - 24) * index) / 8
               const finishY = horizonY + (startY - horizonY) * 0.08
               graphics.lineStyle(index === 4 ? 1.5 : 1, index % 2 === 0 ? 0x8ceaff : 0xf3cb72, index === 4 ? 0.2 : 0.13)
                    .lineBetween(surfaceX + 8, startY, finishLine - 14, finishY)
          }
          graphics.fillStyle(0xffd14c, 0.22).fillRoundedRect(startLine - 8, surfaceTop, 16, surfaceBottom - surfaceTop, 7)
          graphics.fillStyle(0xffe083, 0.92).fillRoundedRect(startLine - 2, surfaceTop, 4, surfaceBottom - surfaceTop, 2)

          const checkerSize = 12
          const finishWidth = checkerSize * 2
          graphics.fillStyle(0x20d7ff, 0.2).fillRoundedRect(finishLine - 10, surfaceTop - 5, 20, surfaceBottom - surfaceTop + 10, 8)
          graphics.lineStyle(7, 0x38dfff, 0.44)
               .lineBetween(finishLine - 9, surfaceTop - 5, finishLine - 9, surfaceBottom + 5)
               .lineBetween(finishLine + 9, surfaceTop - 5, finishLine + 9, surfaceBottom + 5)
          graphics.lineStyle(3, 0xffd45e, 0.95)
               .lineBetween(finishLine - 11, surfaceTop - 5, finishLine + 11, surfaceTop - 5)
               .lineBetween(finishLine - 11, surfaceBottom + 5, finishLine + 11, surfaceBottom + 5)
          graphics.fillStyle(0xf4fbff, 0.98).fillRect(finishLine - finishWidth / 2, surfaceTop, finishWidth, surfaceBottom - surfaceTop)
          for (let row = 0; row < Math.ceil((surfaceBottom - surfaceTop) / checkerSize); row += 1) {
               for (let column = 0; column < 2; column += 1) {
                    if ((row + column) % 2 === 0) {
                         graphics.fillStyle(0x08305e, 1).fillRect(
                              finishLine - finishWidth / 2 + column * checkerSize,
                              surfaceTop + row * checkerSize,
                              checkerSize,
                              Math.min(checkerSize, surfaceBottom - (surfaceTop + row * checkerSize)),
                         )
                    }
               }
          }
          graphics.lineStyle(2, 0xffd45e, 0.95)
               .lineBetween(finishLine - finishWidth / 2 - 2, surfaceTop, finishLine - finishWidth / 2 - 2, surfaceBottom)
               .lineBetween(finishLine + finishWidth / 2 + 2, surfaceTop, finishLine + finishWidth / 2 + 2, surfaceBottom)
          graphics.fillStyle(0x09234c, 0.94).fillRoundedRect(finishLine - 34, surfaceTop - 25, 68, 18, 7)
          graphics.lineStyle(1.5, 0xffd45e, 0.95).strokeRoundedRect(finishLine - 34, surfaceTop - 25, 68, 18, 7)
          this.add.text(scaleX(finishLine), surfaceTop - 16, 'FINISH', {
               fontFamily: '"Segoe UI", Arial, sans-serif',
               fontSize: '9px',
               fontStyle: 'bold',
               color: '#fff2b0',
               letterSpacing: 0.8,
          }).setOrigin(0.5).setDepth(2).setData('track-label', true)

          graphics.fillStyle(0xf7fbff, 0.94).fillRect(0, height - 13, width, 13)
          const tileWidth = 22
          for (let x = 0; x < width; x += tileWidth) {
               if (Math.floor(x / tileWidth) % 2 === 0) {
                    graphics.fillStyle(0x102e66, 1).fillRect(x, height - 13, tileWidth, 7)
                    graphics.fillStyle(0x102e66, 1).fillRect(x + tileWidth / 2, height - 6, tileWidth / 2, 6)
               } else {
                    graphics.fillStyle(0x102e66, 1).fillRect(x + tileWidth / 2, height - 13, tileWidth / 2, 7)
                    graphics.fillStyle(0x102e66, 1).fillRect(x, height - 6, tileWidth / 2, 6)
               }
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
               const runnersById = new Map(this.runners.map((runner) => [runner.racer.id, runner]))
               const numberLabelY: number[] = []
               const nameLabelY: number[] = []
               for (const state of rankings) {
                    const runner = runnersById.get(state.racer.id)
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
               runner.trail
                    .setVisible(trailVisible)
                    .setPosition(runner.positionX, runner.positionY + bounce - 12)
                    .setDepth(3 + runner.positionY / 1000)
               if (trailVisible) {
                    const trailLength = 38 + velocityRatio * 40
                    const pulse = 0.82 + Math.sin(this.raceClock * 18 + runner.wobble) * 0.18
                    const boosted = activeEvent === 'final-sprint' || runner.overtakingUntil > this.raceClock
                    const trailGlow = boosted ? 0.42 : 0.32
                    runner.trail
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
               runner.label
                    .setPosition(runner.positionX, runner.positionY - this.racerSize * 0.48 + Math.sin(this.raceClock * 2 + index) * 0.5)
                    .setDepth(7 + runner.positionY / 1000)
               runner.numberLabel
                    .setPosition(runner.positionX, runner.positionY - this.racerSize * 0.56)
                    .setDepth(8 + runner.positionY / 1000)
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
          active.forEach((runner) => {
               const index = runnerIndices.get(runner)
               if (index === undefined) return
               const currentY = yByRunner.get(index)
               if (currentY === undefined) return
               const cellX = Math.floor(runner.positionX / cellSize)
               const cellY = Math.floor(currentY / cellSize)
               for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
                    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
                         const neighbors = cells.get(`${cellX + offsetX}:${cellY + offsetY}`)
                         if (!neighbors) continue
                         for (const otherIndex of neighbors) {
                              if (otherIndex <= index) continue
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