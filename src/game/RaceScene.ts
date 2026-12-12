import Phaser from 'phaser'
import type { CharacterAnimationState, RacePhase, RaceResult, Racer } from '../types'
import { CHARACTERS, getCharacter } from '../data/characters'
import { createRacePlan, createSeededRandom } from './raceSimulation'

export interface RaceCallbacks {
     onPhaseChange: (phase: RacePhase) => void
     onCountdown: (label: string) => void
     onStandings: (standings: RaceResult[]) => void
     onWinner: (results: RaceResult[], seed: string) => void
     onSeed: (seed: string) => void
}

export interface StartRaceOptions {
     racers: Racer[]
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
     surgeStrength: number
     surgeFrequency: number
     finishedAt: number | null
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
     private startLineX = 174
     private finishLineX = 1070
     private raceOptions: StartRaceOptions | null = null
     private phase: RacePhase = 'setup'
     private countdownElapsed = 0
     private raceElapsed = 0
     private countdownLabel = ''
     private winnerSeed = ''
     private random = Math.random
     private raceClock = 0
     private standingsElapsed = 0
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
          this.laneHeight = (this.trackHeight - 102) / Math.max(racers.length, 1)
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
          this.laneHeight = (this.trackHeight - 102) / Math.max(options.racers.length, 1)
          if (this.scale.height !== this.trackHeight) this.scale.resize(1200, this.trackHeight)

          const plan = createRacePlan(options.seed)
          this.winnerSeed = plan.seed
          this.random = createSeededRandom(`${plan.seed}-pace`)
          this.raceClock = 0
          this.standingsElapsed = 0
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
          this.clearConfetti()
          this.previewState = 'idle'
          this.runners.forEach((runner) => {
               runner.progress = 0
               runner.finishedAt = null
               runner.image.setX(this.startLineX + 30)
               runner.image.setRotation(0)
               this.setRunnerAnimation(runner, 'idle', true)
          })
          this.setPhase('setup')
          this.callbacks?.onCountdown('')
          this.callbacks?.onStandings(this.getStandings())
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
               this.updateRacePositions(seconds)
               if (this.runners.every((runner) => runner.finishedAt !== null)) this.finishRace()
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
               const y = 86 + this.laneHeight * (index + 0.5)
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
                    pace: 0.78 + this.random() * 0.44,
                    surgeStrength: 0.18 + this.random() * 0.18,
                    surgeFrequency: 0.38 + this.random() * 0.32,
                    finishedAt: null,
                    animationState: 'idle',
                    animationElapsed: 0,
                    animationFrame: 0,
                    laneY: y,
               }
          })
          this.callbacks?.onStandings(this.getStandings())
     }

     private redrawTrack() {
          if (!this.trackGraphics) return
          const graphics = this.trackGraphics
          const width = 1200
          const height = this.trackHeight
          const top = 86
          const bottom = height - 16
          this.startLineX = 150
          this.finishLineX = width - 94

          graphics.clear()
          graphics.fillStyle(0x1685dd, 1).fillRect(0, 0, width, height)
          graphics.fillStyle(0x38b8f5, 1).fillRect(0, 0, width, 22)
          graphics.fillStyle(0x238fe3, 1).fillRect(0, 22, width, 24)
          graphics.fillStyle(0x176ec3, 1).fillRect(0, 46, width, 35)
          graphics.fillStyle(0x9aeaf5, 1)
               .fillEllipse(120, 83, 370, 88)
               .fillEllipse(1030, 80, 450, 90)
          graphics.fillStyle(0x1956a1, 1)
               .fillRect(10, 23, 210, 42)
               .fillRect(975, 17, 214, 48)
          graphics.fillStyle(0x3e9bd7, 1)
               .fillRect(24, 31, 24, 34)
               .fillRect(54, 27, 38, 38)
               .fillRect(101, 34, 30, 31)
               .fillRect(146, 28, 29, 37)
               .fillRect(992, 26, 30, 39)
               .fillRect(1031, 31, 34, 34)
               .fillRect(1074, 25, 25, 40)
               .fillRect(1110, 32, 54, 33)
          graphics.fillStyle(0xffe98a, 1)
          for (let windowX = 29; windowX < 211; windowX += 31) {
               graphics.fillRect(windowX, 37, 6, 8).fillRect(windowX, 52, 6, 7)
          }
          for (let windowX = 994; windowX < 1175; windowX += 32) {
               graphics.fillRect(windowX, 34, 6, 8).fillRect(windowX, 49, 6, 7)
          }
          graphics.fillStyle(0x42c7e7, 1)
               .fillRoundedRect(470, 9, 260, 48, 18)
          graphics.lineStyle(3, 0xffd76d, 1).strokeRoundedRect(470, 9, 260, 48, 18)
          this.children.list
               .filter((child) => child.getData('track-label'))
               .forEach((child) => child.destroy())
          this.add.text(600, 33, 'LUCKY RACE', {
               fontFamily: 'Trebuchet MS, sans-serif',
               fontSize: '22px',
               fontStyle: 'bold',
               color: '#ffffff',
               stroke: '#1760a2',
               strokeThickness: 5,
          }).setOrigin(0.5).setDepth(2).setName('finish-label').setData('track-label', true)
          graphics.fillStyle(0x4ab79d, 1)
               .fillEllipse(14, height - 25, 300, 142)
               .fillEllipse(1185, height - 23, 340, 140)
          graphics.fillStyle(0x3e9d8c, 1)
               .fillEllipse(116, height - 8, 240, 104)
               .fillEllipse(1080, height - 7, 250, 98)
          graphics.fillStyle(0xffffff, 0.75)
               .fillCircle(198, 29, 17)
               .fillCircle(220, 25, 24)
               .fillCircle(247, 31, 16)
               .fillCircle(790, 26, 15)
               .fillCircle(812, 22, 22)
               .fillCircle(838, 29, 15)
          graphics.fillStyle(0xffd268, 1).fillCircle(1080, 31, 24)
          graphics.fillStyle(0xffefb4, 1).fillCircle(1080, 31, 16)

          for (let treeX = 28; treeX < width; treeX += 92) {
               const treeY = treeX % 2 === 0 ? 59 : 67
               graphics.fillStyle(0x348b7f, 1).fillRect(treeX - 3, treeY + 9, 6, 21)
               graphics.fillStyle(treeX % 3 === 0 ? 0x4ba994 : 0x59b49b, 1)
                    .fillCircle(treeX, treeY, 13)
                    .fillCircle(treeX - 8, treeY + 5, 8)
                    .fillCircle(treeX + 8, treeY + 5, 8)
          }

          graphics.fillStyle(0x123a77, 0.52).fillRoundedRect(79, top - 5, width - 147, bottom - top + 22, 32)
          graphics.fillStyle(0x19c9fa, 1).fillRoundedRect(75, top - 10, width - 150, bottom - top + 20, 32)
          graphics.lineStyle(4, 0xffd15e, 1).strokeRoundedRect(82, top - 5, width - 164, bottom - top + 10, 27)
          graphics.fillStyle(0xf6fdff, 1).fillRoundedRect(86, top - 2, width - 172, bottom - top + 4, 25)
          graphics.fillStyle(0x1556a2, 1).fillRoundedRect(92, top + 4, width - 184, bottom - top - 8, 21)

          this.racers.forEach((_racer, index) => {
               const laneTop = top + index * this.laneHeight
               const center = laneTop + this.laneHeight / 2
               const laneColor = index % 2 === 0 ? 0x104887 : 0x0d417d
               graphics.fillStyle(laneColor, 1).fillRect(106, laneTop + 1, width - 202, this.laneHeight - 2)
               graphics.fillStyle(0xffffff, 0.82).fillRect(100, laneTop, width - 194, 2)
               graphics.fillStyle(0x062b60, 0.5).fillRect(100, laneTop + this.laneHeight - 2, width - 194, 2)
               graphics.fillStyle(0xffffff, 0.7)
               for (let markX = this.startLineX + 54; markX < this.finishLineX - 38; markX += 108) {
                    graphics.fillRoundedRect(markX, center - 2, 38, 4, 2)
               }
               graphics.fillStyle(0x063c82, 1).fillRoundedRect(35, center - 23, 82, 46, 17)
               graphics.lineStyle(3, 0xffd15e, 1).strokeRoundedRect(35, center - 23, 82, 46, 17)
               graphics.fillStyle(0x19c9fa, 1).fillRoundedRect(40, center - 19, 72, 38, 14)
               graphics.fillStyle(0x123d79, 1).fillRoundedRect(44, center - 16, 64, 32, 12)
               graphics.fillStyle(0xffd267, 1).fillCircle(76, center, 13)
               graphics.fillStyle(0xfff4c9, 1).fillCircle(76, center, 9)
               graphics.fillStyle(0x1556a2, 1).fillCircle(76, center, 6)
          })

          graphics.fillStyle(0xffe78a, 1).fillRoundedRect(this.startLineX - 4, top, 8, bottom - top, 4)
          const squareSize = 12
          for (let row = 0; row < Math.ceil((bottom - top) / squareSize); row += 1) {
               for (let column = 0; column < 2; column += 1) {
                    graphics.fillStyle((row + column) % 2 === 0 ? 0xffffff : 0x263e50, 1)
                         .fillRect(this.finishLineX - squareSize + column * squareSize, top + row * squareSize, squareSize, squareSize)
               }
          }
          graphics.fillStyle(0x083b81, 1).fillRoundedRect(this.finishLineX - 60, 34, 120, 32, 12)
          graphics.fillStyle(0xffe78a, 1).fillRoundedRect(this.finishLineX - 56, 30, 112, 28, 11)
          this.add.text(this.finishLineX, 44, 'FINISH', {
               fontFamily: 'Trebuchet MS, sans-serif',
               fontSize: '13px',
               fontStyle: 'bold',
               color: '#76551a',
          }).setOrigin(0.5).setDepth(3).setName('finish-label').setData('track-label', true)
     }

     private updateRacePositions(seconds: number) {
          if (!this.raceOptions) return
          const options = this.raceOptions
          const targetDuration = options.durationSeconds
          this.runners.forEach((runner) => {
               if (runner.finishedAt !== null) return
               const surge = Math.sin(this.raceElapsed * runner.surgeFrequency + runner.wobble) * runner.surgeStrength
                    + Math.sin(this.raceElapsed * runner.surgeFrequency * 0.47 + runner.wobble * 2.3) * runner.surgeStrength * 0.62
               const paceFactor = Phaser.Math.Clamp(runner.pace + surge, 0.42, 1.55)
               runner.progress = Phaser.Math.Clamp(
                    runner.progress + seconds * options.speed * paceFactor / targetDuration,
                    0,
                    1,
               )
               if (runner.progress >= 1) {
                    runner.finishedAt = this.raceElapsed
                    runner.image.setX(this.finishLineX - 28)
                    const isFirstFinisher = this.runners.every((other) =>
                         other === runner || other.finishedAt === null,
                    )
                    this.setRunnerAnimation(runner, isFirstFinisher ? 'win' : 'idle', true)
                    if (isFirstFinisher) runner.image.setTint(0xfff3ad)
               } else {
                    runner.image.setX(this.startLineX + 30 + (this.finishLineX - this.startLineX - 60) * runner.progress)
               }
               runner.label.setX(runner.image.x)
          })
          this.standingsElapsed += seconds
          if (this.standingsElapsed >= 0.14) {
               this.standingsElapsed = 0
               this.callbacks?.onStandings(this.getStandings())
          }
     }

     private getStandings(): RaceResult[] {
          return [...this.runners]
               .sort((left, right) => {
                    if (left.finishedAt !== null && right.finishedAt !== null) return left.finishedAt - right.finishedAt
                    if (left.finishedAt !== null) return -1
                    if (right.finishedAt !== null) return 1
                    return right.progress - left.progress
               })
               .map((runner, index) => ({
                    ...runner.racer,
                    place: index + 1,
                    finished: runner.finishedAt !== null,
               }))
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
          const results = this.getStandings()
          const winner = this.runners.find((runner) => runner.racer.id === results[0]?.id)
          if (winner) {
               this.runners.forEach((runner) => {
                    if (runner !== winner) this.setRunnerAnimation(runner, 'idle', true)
               })
               winner.image.setTint(0xfff3ad)
          }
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