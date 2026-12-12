import Phaser from 'phaser'
import type { CharacterAnimationState, RaceMode, RacePhase, RaceResult, Racer } from '../types'
import { CHARACTERS, getCharacter } from '../data/characters'
import { createRacePlan, createSeededRandom } from './raceSimulation'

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
     label: Phaser.GameObjects.Text
     numberLabel: Phaser.GameObjects.Text
     baseScaleX: number
     baseScaleY: number
     progress: number
     wobble: number
     pace: number
     animationState: CharacterAnimationState
     animationElapsed: number
     animationFrame: number
     laneY: number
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
     private progressGraphics!: Phaser.GameObjects.Graphics
     private startLineX = 174
     private finishLineX = 1070
     private raceOptions: StartRaceOptions | null = null
     private finishOrder: string[] = []
     private phase: RacePhase = 'setup'
     private countdownElapsed = 0
     private raceElapsed = 0
     private countdownLabel = ''
     private winnerSeed = ''
     private random = Math.random
     private raceClock = 0
     private confettiPieces: ConfettiPiece[] = []
     private laneHeight = 72
     private trackHeight = 560
     private showNames = false
     private showNumbers = true
     private previewState: CharacterAnimationState = 'idle'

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
          this.trackGraphics = this.add.graphics().setDepth(-10)
          this.progressGraphics = this.add.graphics().setDepth(1)
          this.scale.on(Phaser.Scale.Events.RESIZE, this.redrawTrack, this)
          this.redrawTrack()
          this.onReady(this)
     }

     setCallbacks(callbacks: RaceCallbacks) {
          this.callbacks = callbacks
     }

     setRacers(racers: Racer[]) {
          this.racers = racers
          this.trackHeight = Math.max(560, racers.length * 72 + 78)
          this.laneHeight = (this.trackHeight - 78) / Math.max(racers.length, 1)
          if (this.scale.height !== this.trackHeight) this.scale.resize(1200, this.trackHeight)
          this.rebuildRunners()
          const state = this.phase === 'racing' ? 'run' : this.phase === 'countdown' ? 'idle' : this.previewState
          this.runners.forEach((runner) => this.setRunnerAnimation(runner, state, true))
          this.redrawTrack()
     }

     previewAnimation(state: CharacterAnimationState) {
          if (this.phase !== 'setup') return
          this.previewState = state
          this.runners.forEach((runner) => this.setRunnerAnimation(runner, state, true))
     }

     setDisplayOptions(showNames: boolean, showNumbers: boolean) {
          this.showNames = showNames
          this.showNumbers = showNumbers
          this.runners.forEach((runner) => {
               runner.label.setVisible(showNames)
               runner.numberLabel.setVisible(showNumbers)
          })
     }

     startRace(options: StartRaceOptions) {
          this.raceOptions = options
          this.setDisplayOptions(options.showNames, options.showNumbers)
          this.racers = options.racers
          this.trackHeight = Math.max(560, options.racers.length * 72 + 78)
          this.laneHeight = (this.trackHeight - 78) / Math.max(options.racers.length, 1)
          if (this.scale.height !== this.trackHeight) this.scale.resize(1200, this.trackHeight)

          const plan = createRacePlan(options.racers, options.seed)
          this.finishOrder = plan.order
          this.winnerSeed = plan.seed
          this.random = createSeededRandom(`${plan.seed}-pace`)
          this.raceClock = 0
          this.previewState = 'idle'
          this.callbacks?.onSeed(plan.seed)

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
          this.raceElapsed = 0
          this.countdownElapsed = 0
          this.finishOrder = []
          this.clearConfetti()
          this.previewState = 'idle'
          this.runners.forEach((runner) => {
               runner.progress = 0
               runner.image.setX(this.startLineX + 30)
               runner.image.setRotation(0)
               this.setRunnerAnimation(runner, 'idle', true)
          })
          this.setPhase('setup')
          this.callbacks?.onCountdown('')
          this.redrawProgress()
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
               this.raceElapsed += seconds * this.raceOptions.speed
               this.updateRacePositions()
               const isFinished = this.raceElapsed >= this.raceOptions.durationSeconds
               if (isFinished) this.finishRace()
          }

          this.updateRunnerAnimations(seconds)
          this.animateRunners(seconds)
          this.updateConfetti(seconds)
     }

     private setPhase(phase: RacePhase) {
          this.phase = phase
          if (phase === 'setup') this.runners.forEach((runner) => this.setRunnerAnimation(runner, this.previewState))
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
          const character = getCharacter(runner.racer.characterId)
          runner.image.setTexture(textureKey)
          runner.image.setDisplaySize(character.raceSize, character.raceSize)
          runner.baseScaleX = runner.image.scaleX
          runner.baseScaleY = runner.image.scaleY
          runner.animationFrame = frameIndex
     }

     private rebuildRunners() {
          this.runners.forEach(({ image, label, numberLabel }) => {
               image.destroy()
               label.destroy()
               numberLabel.destroy()
          })
          this.runners = this.racers.map((racer, index) => {
               const y = 78 + this.laneHeight * (index + 0.5)
               const character = getCharacter(racer.characterId)
               const image = this.add.sprite(this.startLineX + 30, y + 7, `${character.id}-idle-0`)
                    .setDisplaySize(character.raceSize, character.raceSize)
                    .setDepth(3)
                    .setOrigin(0.5, 0.78)
               const label = this.add.text(this.startLineX + 28, y - 22, racer.name, {
                    fontFamily: 'Trebuchet MS, sans-serif',
                    fontSize: '13px',
                    fontStyle: 'bold',
                    color: '#183b59',
                    backgroundColor: '#ffffff',
                    padding: { left: 8, right: 8, top: 4, bottom: 4 },
               }).setOrigin(0.5, 0.5).setDepth(4)
               const numberLabel = this.add.text(72, y, String(index + 1), {
                    fontFamily: 'Trebuchet MS, sans-serif',
                    fontSize: '11px',
                    fontStyle: 'bold',
                    color: '#287ca9',
               }).setOrigin(0.5).setDepth(2).setVisible(this.showNumbers)
               label.setVisible(this.showNames)
               return {
                    racer,
                    image,
                    label,
                    numberLabel,
                    baseScaleX: image.scaleX,
                    baseScaleY: image.scaleY,
                    progress: 0,
                    wobble: this.random() * Math.PI * 2,
                    pace: 0.94 + this.random() * 0.12,
                    animationState: 'idle',
                    animationElapsed: 0,
                    animationFrame: 0,
                    laneY: y,
               }
          })
          this.redrawProgress()
     }

     private redrawTrack() {
          if (!this.trackGraphics) return
          const graphics = this.trackGraphics
          const width = 1200
          const height = this.trackHeight
          const top = 78
          const bottom = height - 12
          this.startLineX = 174
          this.finishLineX = width - 94

          graphics.clear()
          graphics.fillStyle(0xeaf8ff, 1).fillRect(0, 0, width, height)
          graphics.fillStyle(0xd6f3fb, 1).fillRect(0, 0, width, 70)
          graphics.fillStyle(0xffffff, 0.74)
               .fillCircle(90, 27, 24)
               .fillCircle(117, 24, 31)
               .fillCircle(147, 30, 21)
               .fillCircle(882, 23, 20)
               .fillCircle(906, 20, 27)
               .fillCircle(934, 26, 18)
          graphics.fillStyle(0xffcf4b, 1).fillCircle(1092, 31, 19)
          graphics.fillStyle(0xfff0a8, 1).fillCircle(1092, 31, 12)

          graphics.fillStyle(0xffffff, 1).fillRoundedRect(98, top - 8, width - 150, bottom - top + 16, 25)
          graphics.fillStyle(0xe5edf5, 1).fillRoundedRect(108, top, width - 170, bottom - top, 20)

          this.racers.forEach((_racer, index) => {
               const laneTop = top + index * this.laneHeight
               const center = laneTop + this.laneHeight / 2
               const laneColor = index % 2 === 0 ? 0xf9fcff : 0xf0f7fc
               graphics.fillStyle(laneColor, 1).fillRoundedRect(112, laneTop + 1, width - 178, this.laneHeight - 2, 6)
               graphics.fillStyle(0xd9e6ef, 1).fillRect(115, laneTop + this.laneHeight - 1, width - 185, 1)
               graphics.fillStyle(0x4caad8, 1).fillCircle(72, center, 18)
               graphics.fillStyle(0xffffff, 1).fillCircle(72, center, 14)
               graphics.fillStyle(0x287ca9, 1).fillCircle(72, center, 10)
               graphics.fillStyle(0xffffff, 1).fillCircle(72, center, 4)
               for (let markX = 202; markX < this.finishLineX - 18; markX += 68) {
                    graphics.fillStyle(0xb9cbd8, 0.5).fillRoundedRect(markX, center - 1, 23, 2, 1)
               }
          })

          graphics.fillStyle(0xff6a69, 1).fillRoundedRect(this.startLineX - 5, top - 2, 10, bottom - top + 4, 4)
          graphics.fillStyle(0xffffff, 0.95).fillRoundedRect(this.finishLineX - 8, top - 2, 16, bottom - top + 4, 2)
          const squareSize = 8
          for (let row = 0; row < Math.ceil((bottom - top) / squareSize); row += 1) {
               for (let column = 0; column < 2; column += 1) {
                    if ((row + column) % 2 === 0) {
                         graphics.fillStyle(0x194765, 1).fillRect(
                              this.finishLineX - 8 + column * squareSize,
                              top - 2 + row * squareSize,
                              squareSize,
                              squareSize,
                         )
                    }
               }
          }
          graphics.fillStyle(0xfff1ad, 1).fillRoundedRect(this.finishLineX - 52, 33, 99, 28, 12)
          graphics.lineStyle(2, 0xf2bd3c, 1).strokeRoundedRect(this.finishLineX - 52, 33, 99, 28, 12)
          this.add.text(this.finishLineX - 2, 47, 'FINISH', {
               fontFamily: 'Trebuchet MS, sans-serif',
               fontSize: '12px',
               fontStyle: 'bold',
               color: '#785d13',
          }).setOrigin(0.5).setDepth(2).setName('finish-label').setData('track-label', true)
          this.children.list
               .filter((child) => child.getData('track-label'))
               .slice(0, -1)
               .forEach((child) => child.destroy())
          this.redrawProgress()
     }

     private redrawProgress() {
          if (!this.progressGraphics) return
          this.progressGraphics.clear()
          this.runners.forEach((runner) => {
               const width = Math.max(0, (this.finishLineX - this.startLineX) * runner.progress)
               if (width > 0) {
                    this.progressGraphics.fillStyle(runner.progress >= 1 ? 0xffc64a : 0x7dc9e7, 0.75)
                         .fillRoundedRect(this.startLineX + 8, runner.laneY + this.laneHeight * 0.33, width, 3, 2)
               }
          })
     }

     private updateRacePositions() {
          if (!this.raceOptions) return
          const duration = this.raceOptions.durationSeconds
          this.runners.forEach((runner) => {
               const rank = this.finishOrder.indexOf(runner.racer.id)
               const finishTime = duration * (1 + rank * 0.012)
               const ratio = Phaser.Math.Clamp(this.raceElapsed / finishTime, 0, 0.985)
               const variation = Math.sin(this.raceElapsed * (1.3 + runner.pace) + runner.wobble)
                    * 0.052 * Math.sin(Math.PI * ratio)
               runner.progress = Phaser.Math.Clamp(ratio + variation, 0, 0.985)
               runner.image.setX(this.startLineX + 30 + (this.finishLineX - this.startLineX - 70) * runner.progress)
               runner.label.setX(runner.image.x)
          })
          this.redrawProgress()
     }

     private updateRunnerAnimations(seconds: number) {
          if (this.phase === 'paused') return
          this.runners.forEach((runner) => {
               const animation = getCharacter(runner.racer.characterId).animations[runner.animationState]
               const playbackSpeed = this.phase === 'racing' && this.raceOptions ? this.raceOptions.speed : 1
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
          const running = racing || (this.phase === 'setup' && this.previewState === 'run')
          const frozen = this.phase === 'paused' || this.phase === 'finished'
          if (!frozen) this.raceClock += seconds * (racing && this.raceOptions ? this.raceOptions.speed : running ? 1 : 0.45)
          this.runners.forEach((runner, index) => {
               const bounce = frozen ? 0 : Math.sin(this.raceClock * (running ? 14 : 3.2) + runner.wobble + index) * (running ? 11 : 1.4)
               runner.image.setY(runner.laneY + 7 + bounce)
               runner.image.setRotation(frozen ? 0 : Math.sin(this.raceClock * 3 + runner.wobble) * (running ? 0.08 : 0.012))
               const squash = frozen ? 1 : 1 + Math.sin(this.raceClock * 9 + runner.wobble) * (running ? 0.065 : 0.007)
               runner.image.setScale(runner.baseScaleX * squash, runner.baseScaleY / squash)
               runner.label.setY(runner.laneY - 22 + Math.sin(this.raceClock * 2 + index) * 0.8)
          })
     }

     private finishRace() {
          if (!this.raceOptions) return
          const resultById = new Map(this.raceOptions.racers.map((racer) => [racer.id, racer]))
          const results = this.finishOrder.flatMap((id, index) => {
               const racer = resultById.get(id)
               return racer ? [{ ...racer, place: index + 1 }] : []
          })
          const winner = this.runners.find((runner) => runner.racer.id === results[0]?.id)
          if (winner) {
               winner.progress = 1
               winner.image.setX(this.finishLineX - 32)
               this.runners.forEach((runner) => this.setRunnerAnimation(runner, runner === winner ? 'win' : 'idle', true))
               winner.image.setTint(0xfff3ad)
          }
          this.redrawProgress()
          if (this.raceOptions.confetti) this.launchConfetti()
          this.setPhase('finished')
          this.callbacks?.onWinner(results, this.winnerSeed)
     }

     private launchConfetti() {
          const colors = [0xff5b64, 0xffc83d, 0x39b6d5, 0x74c994, 0x9a83ed]
          for (let index = 0; index < 130; index += 1) {
               const graphics = this.add.circle(
                    Phaser.Math.Between(250, 950),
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
          this.runners.forEach((runner) => runner.image.clearTint())
     }
}