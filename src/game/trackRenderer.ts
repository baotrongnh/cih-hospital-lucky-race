import Phaser from 'phaser'
import type { RacePhase } from '../types'

export interface TrackRendererConfig {
     sceneWidth: number
     sceneHeight: number
     designWidth: number
     trackTop: number
     startLineX: number
     finishLineX: number
}

export interface TrackAnimationState {
     phase: RacePhase
     countdownLabel: string
     leaderProgress: number
     deltaSeconds: number
}

const TEXTURE_KEY = 'lucky-race-track-backdrop'

function roundedRectPath(
     ctx: CanvasRenderingContext2D,
     x: number,
     y: number,
     w: number,
     h: number,
     r: number,
) {
     const radius = Math.min(r, w / 2, h / 2)
     ctx.beginPath()
     ctx.moveTo(x + radius, y)
     ctx.arcTo(x + w, y, x + w, y + h, radius)
     ctx.arcTo(x + w, y + h, x, y + h, radius)
     ctx.arcTo(x, y + h, x, y, radius)
     ctx.arcTo(x, y, x + w, y, radius)
     ctx.closePath()
}

export class TrackRenderer {
     private readonly scene: Phaser.Scene
     private readonly config: TrackRendererConfig
     private backdropImage: Phaser.GameObjects.Image | null = null
     private dynamicGraphics: Phaser.GameObjects.Graphics
     private ledGlowGraphics: Phaser.GameObjects.Graphics
     private racerCountText: Phaser.GameObjects.Text | null = null
     private clock = 0
     private lastRenderScale = 0
     private racerCount = 0

     // Precomputed perimeter points in 1400x620 world coordinates
     private readonly perimeterPoints: Array<{ x: number; y: number }> = []

     constructor(scene: Phaser.Scene, config: TrackRendererConfig) {
          this.scene = scene
          this.config = config
          this.dynamicGraphics = scene.add.graphics().setDepth(1.5)
          this.ledGlowGraphics = scene.add.graphics()
               .setDepth(1.6)
               .setBlendMode(Phaser.BlendModes.ADD)
          this.buildPerimeterPoints()
          this.ensureStaticBackdrop(true)
          this.createCounterLabel()
     }

     setRacerCount(count: number) {
          this.racerCount = count
          if (this.racerCountText) {
               this.racerCountText.setText(`TỔNG SỐ ${count} TAY ĐUA`)
          }
     }

     refresh() {
          this.ensureStaticBackdrop(false)
     }

     update(state: TrackAnimationState) {
          const speedMult = state.phase === 'racing'
               ? 1.55
               : state.phase === 'countdown'
                    ? 2.0
                    : 0.9
          this.clock += state.deltaSeconds * speedMult
          this.drawAnimatedOverlay(state)
     }

     destroy() {
          this.backdropImage?.destroy()
          this.backdropImage = null
          this.dynamicGraphics.destroy()
          this.ledGlowGraphics.destroy()
          this.racerCountText?.destroy()
          this.racerCountText = null
          if (this.scene.textures.exists(TEXTURE_KEY)) {
               this.scene.textures.remove(TEXTURE_KEY)
          }
     }

     private sx(designX: number) {
          return designX * (this.config.sceneWidth / this.config.designWidth)
     }

     private getTrackGeometry() {
          const w = this.config.sceneWidth
          const h = this.config.sceneHeight
          const top = this.config.trackTop
          const boardBottom = h - 16
          const frameX = 6
          const frameY = top
          const frameW = w - 12
          const frameH = boardBottom - top - 2
          const surfaceX = 12
          const surfaceY = top + 10
          const surfaceW = w - 24
          const surfaceH = boardBottom - surfaceY - 10
          const surfaceTop = surfaceY + 8
          const surfaceBottom = surfaceY + surfaceH - 8
          return {
               w,
               h,
               top,
               boardBottom,
               frameX,
               frameY,
               frameW,
               frameH,
               surfaceX,
               surfaceY,
               surfaceW,
               surfaceH,
               surfaceTop,
               surfaceBottom,
          }
     }

     private buildPerimeterPoints() {
          const { frameX, frameY, frameW, frameH } = this.getTrackGeometry()
          const rx0 = frameX
          const ry0 = frameY
          const rx1 = frameX + frameW
          const ry1 = frameY + frameH
          const cornerR = 12
          this.perimeterPoints.length = 0

          const pushLine = (ax: number, ay: number, bx: number, by: number, steps: number) => {
               for (let s = 0; s < steps; s += 1) {
                    const t = s / steps
                    this.perimeterPoints.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t })
               }
          }
          const pushArc = (cx: number, cy: number, a0: number, a1: number, steps: number) => {
               for (let s = 0; s < steps; s += 1) {
                    const a = a0 + (a1 - a0) * (s / steps)
                    this.perimeterPoints.push({ x: cx + Math.cos(a) * cornerR, y: cy + Math.sin(a) * cornerR })
               }
          }

          pushLine(rx0 + cornerR, ry0, rx1 - cornerR, ry0, 44)
          pushArc(rx1 - cornerR, ry0 + cornerR, -Math.PI / 2, 0, 5)
          pushLine(rx1, ry0 + cornerR, rx1, ry1 - cornerR, 16)
          pushArc(rx1 - cornerR, ry1 - cornerR, 0, Math.PI / 2, 5)
          pushLine(rx1 - cornerR, ry1, rx0 + cornerR, ry1, 44)
          pushArc(rx0 + cornerR, ry1 - cornerR, Math.PI / 2, Math.PI, 5)
          pushLine(rx0, ry1 - cornerR, rx0, ry0 + cornerR, 16)
          pushArc(rx0 + cornerR, ry0 + cornerR, Math.PI, Math.PI * 1.5, 5)
     }

     private createCounterLabel() {
          this.racerCountText?.destroy()
          this.racerCountText = this.scene.add.text(
               this.config.sceneWidth / 2,
               129,
               `TỔNG SỐ ${this.racerCount} TAY ĐUA`,
               {
                    fontFamily: '"Segoe UI", Tahoma, Arial, sans-serif',
                    fontSize: '11px',
                    fontStyle: 'bold',
                    color: '#fff4bd',
                    letterSpacing: 0.9,
               },
          ).setOrigin(0.5).setDepth(2)
     }

     private ensureStaticBackdrop(force: boolean) {
          const renderScale = Math.max(
               1,
               Math.min(2, this.scene.scale.width / this.config.sceneWidth || 1),
          )
          if (!force && Math.abs(renderScale - this.lastRenderScale) < 0.05 && this.backdropImage) {
               return
          }
          this.lastRenderScale = renderScale

          const pixelW = Math.round(this.config.sceneWidth * renderScale)
          const pixelH = Math.round(this.config.sceneHeight * renderScale)

          if (this.scene.textures.exists(TEXTURE_KEY)) {
               this.scene.textures.remove(TEXTURE_KEY)
          }

          const canvasTexture = this.scene.textures.createCanvas(TEXTURE_KEY, pixelW, pixelH)
          if (!canvasTexture) return
          const ctx = canvasTexture.getContext()
          ctx.save()
          ctx.scale(renderScale, renderScale)
          this.paintStaticScene(ctx)
          ctx.restore()
          canvasTexture.refresh()

          if (!this.backdropImage) {
               this.backdropImage = this.scene.add.image(0, 0, TEXTURE_KEY)
                    .setOrigin(0, 0)
                    .setDisplaySize(this.config.sceneWidth, this.config.sceneHeight)
                    .setDepth(-10)
          } else {
               this.backdropImage
                    .setTexture(TEXTURE_KEY)
                    .setDisplaySize(this.config.sceneWidth, this.config.sceneHeight)
          }
     }

     private paintStaticScene(ctx: CanvasRenderingContext2D) {
          const g = this.getTrackGeometry()
          const { w, h, top } = g

          // 1. Arena lower base & radiant bright hospital sky above
          const arenaBaseGrad = ctx.createLinearGradient(0, top - 6, 0, h)
          arenaBaseGrad.addColorStop(0, '#071b3e')
          arenaBaseGrad.addColorStop(0.5, '#061533')
          arenaBaseGrad.addColorStop(1, '#040e24')
          ctx.fillStyle = arenaBaseGrad
          ctx.fillRect(0, top - 6, w, h - (top - 6))

          const skyGrad = ctx.createLinearGradient(0, 0, 0, top + 6)
          skyGrad.addColorStop(0, '#0b3d8f')
          skyGrad.addColorStop(0.38, '#1a6bc9')
          skyGrad.addColorStop(0.76, '#65c5f6')
          skyGrad.addColorStop(1, '#c8f3ff')
          ctx.fillStyle = skyGrad
          ctx.fillRect(0, 0, w, top + 6)

          // Central radiant sunlight & subtle volumetric rays
          const centerX = w / 2
          const sunGlow = ctx.createRadialGradient(centerX, 52, 18, centerX, 58, 340)
          sunGlow.addColorStop(0, 'rgba(255, 248, 205, 0.45)')
          sunGlow.addColorStop(0.38, 'rgba(255, 232, 155, 0.22)')
          sunGlow.addColorStop(0.7, 'rgba(130, 224, 255, 0.14)')
          sunGlow.addColorStop(1, 'rgba(130, 224, 255, 0)')
          ctx.fillStyle = sunGlow
          ctx.fillRect(centerX - 360, 0, 720, top + 4)

          ctx.save()
          ctx.fillStyle = 'rgba(230, 249, 255, 0.11)'
          const rayAngles = [-0.95, -0.66, -0.38, -0.14, 0.14, 0.38, 0.66, 0.95]
          for (const angle of rayAngles) {
               ctx.beginPath()
               ctx.moveTo(centerX, 138)
               ctx.lineTo(centerX + Math.tan(angle - 0.085) * 200, 0)
               ctx.lineTo(centerX + Math.tan(angle + 0.085) * 200, 0)
               ctx.closePath()
               ctx.fill()
          }
          ctx.restore()

          // Soft volumetric clouds
          this.paintCloud(ctx, this.sx(138), 32, 1.0)
          this.paintCloud(ctx, this.sx(285), 24, 0.65)
          this.paintCloud(ctx, this.sx(915), 24, 0.65)
          this.paintCloud(ctx, this.sx(1062), 32, 1.0)

          // Distant hospital campus towers with atmospheric depth
          this.paintDistantTower(ctx, this.sx(304), 66, 74, 80)
          this.paintDistantTower(ctx, this.sx(828), 66, 74, 80)

          // Subtle stadium floodlight masts behind wings
          this.paintStadiumLight(ctx, this.sx(360), 42, 1)
          this.paintStadiumLight(ctx, this.sx(840), 42, -1)

          // Left & Right Hospital Wings (preserving exact department names & CIH logo2)
          this.paintHospitalWing(ctx, 'left', 'ĐƠN NGUYÊN\nTHẨM MỸ &\nY HỌC TÁI TẠO', '#149a84')
          this.paintHospitalWing(ctx, 'right', 'KHOA GÂY MÊ\nHỒI SỨC', '#1e66a4')

          // Trees & bushes with layered sunlight shading
          this.paintTree(ctx, this.sx(15), 146, 0.9)
          this.paintTree(ctx, this.sx(1185), 146, 0.9)
          this.paintTree(ctx, this.sx(349), 146, 0.6)
          this.paintTree(ctx, this.sx(851), 146, 0.6)
          this.paintBush(ctx, this.sx(58), 146, 0.88)
          this.paintBush(ctx, this.sx(206), 146, 0.78)
          this.paintBush(ctx, this.sx(298), 146, 0.68)
          this.paintBush(ctx, this.sx(902), 146, 0.68)
          this.paintBush(ctx, this.sx(994), 146, 0.78)
          this.paintBush(ctx, this.sx(1142), 146, 0.88)

          // Top corner botanical framing
          this.paintCornerFoliage(ctx, 0, 0, 1)
          this.paintCornerFoliage(ctx, w, 0, -1)

          // Waving checkered racing flags beside central title plaque
          this.paintCheckeredFlag(ctx, this.sx(372), -1)
          this.paintCheckeredFlag(ctx, this.sx(828), 1)

          // Center Event Emblem Plaque + Slogan Ribbon + Counter Pill Backdrop
          this.paintCenterPlaque(ctx)

          // 2. Upgraded Premium Dark-Tech Stadium Track Surface
          this.paintTrackHousingAndAsphalt(ctx)
          this.paintTrackMarkings(ctx)
          this.paintStartAndFinishZones(ctx)
          this.paintBottomApron(ctx)
     }

     private paintCloud(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) {
          ctx.save()
          ctx.translate(cx, cy)
          ctx.scale(scale, scale)
          const grad = ctx.createLinearGradient(0, -24, 0, 18)
          grad.addColorStop(0, 'rgba(255, 255, 255, 0.52)')
          grad.addColorStop(1, 'rgba(210, 242, 255, 0.14)')
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.arc(-28, 6, 15, 0, Math.PI * 2)
          ctx.arc(-6, -3, 22, 0, Math.PI * 2)
          ctx.arc(20, 4, 17, 0, Math.PI * 2)
          ctx.arc(38, 9, 12, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
     }

     private paintStadiumLight(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1) {
          ctx.save()
          ctx.strokeStyle = 'rgba(220, 244, 255, 0.45)'
          ctx.lineWidth = 3
          ctx.beginPath()
          ctx.moveTo(x, 144)
          ctx.lineTo(x + dir * 8, y + 10)
          ctx.stroke()

          ctx.translate(x + dir * 8, y + 8)
          ctx.rotate(dir * 0.22)
          roundedRectPath(ctx, -18, -7, 36, 14, 3)
          ctx.fillStyle = '#18447b'
          ctx.fill()
          ctx.strokeStyle = 'rgba(186, 232, 255, 0.65)'
          ctx.lineWidth = 1.2
          ctx.stroke()

          for (let col = 0; col < 4; col += 1) {
               for (let row = 0; row < 2; row += 1) {
                    const lx = -12 + col * 8
                    const ly = -3 + row * 6
                    ctx.fillStyle = '#fff9d6'
                    ctx.beginPath()
                    ctx.arc(lx, ly, 2.1, 0, Math.PI * 2)
                    ctx.fill()
               }
          }
          ctx.restore()
     }

     private paintDistantTower(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
          const grad = ctx.createLinearGradient(x, y, x, y + h)
          grad.addColorStop(0, 'rgba(208, 238, 254, 0.92)')
          grad.addColorStop(1, 'rgba(128, 186, 224, 0.88)')
          roundedRectPath(ctx, x, y, w, h, 4)
          ctx.fillStyle = grad
          ctx.fill()

          ctx.fillStyle = 'rgba(244, 252, 255, 0.95)'
          ctx.fillRect(x - 2, y - 3, w + 4, 4)

          ctx.fillStyle = 'rgba(62, 134, 192, 0.42)'
          for (let row = 0; row < 5; row += 1) {
               ctx.fillRect(x + 7, y + 7 + row * 13, w - 14, 6)
          }
     }

     private paintHospitalWing(
          ctx: CanvasRenderingContext2D,
          side: 'left' | 'right',
          department: string,
          accentColor: string,
     ) {
          const isLeft = side === 'left'
          const outerX = this.sx(isLeft ? 14 : 1186)
          const midX = this.sx(isLeft ? 228 : 972)
          const innerX = this.sx(isLeft ? 340 : 860)
          const outerTopY = 16
          const midTopY = 33
          const innerTopY = 54
          const baseY = 146

          // Soft ambient building drop shadow
          ctx.save()
          ctx.fillStyle = 'rgba(9, 44, 92, 0.22)'
          ctx.beginPath()
          ctx.moveTo(outerX + (isLeft ? -4 : 4), outerTopY + 5)
          ctx.lineTo(midX, midTopY + 5)
          ctx.lineTo(innerX + (isLeft ? 4 : -4), innerTopY + 5)
          ctx.lineTo(innerX + (isLeft ? 4 : -4), baseY + 2)
          ctx.lineTo(outerX + (isLeft ? -4 : 4), baseY + 2)
          ctx.closePath()
          ctx.fill()
          ctx.restore()

          // Glass curtain-wall wing
          const glassGrad = ctx.createLinearGradient(midX, midTopY, innerX, baseY)
          glassGrad.addColorStop(0, '#12569a')
          glassGrad.addColorStop(0.42, '#2484c9')
          glassGrad.addColorStop(0.8, '#4eb6e8')
          glassGrad.addColorStop(1, '#79daf8')
          ctx.beginPath()
          ctx.moveTo(midX, midTopY)
          ctx.lineTo(innerX, innerTopY)
          ctx.lineTo(innerX, baseY)
          ctx.lineTo(midX, baseY)
          ctx.closePath()
          ctx.fillStyle = glassGrad
          ctx.fill()

          // Specular sunlight diagonal reflection on glass
          const lowX = Math.min(midX, innerX)
          const highX = Math.max(midX, innerX)
          const glassW = highX - lowX
          const topAt = (px: number) => {
               const t = (px - midX) / (innerX - midX)
               return midTopY + (innerTopY - midTopY) * t
          }
          ctx.save()
          ctx.beginPath()
          ctx.moveTo(midX, midTopY)
          ctx.lineTo(innerX, innerTopY)
          ctx.lineTo(innerX, baseY)
          ctx.lineTo(midX, baseY)
          ctx.closePath()
          ctx.clip()

          const reflGrad = ctx.createLinearGradient(lowX, midTopY, highX, baseY)
          reflGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)')
          reflGrad.addColorStop(0.5, 'rgba(255, 236, 178, 0.16)')
          reflGrad.addColorStop(1, 'rgba(255, 255, 255, 0.04)')
          ctx.fillStyle = reflGrad
          ctx.beginPath()
          ctx.moveTo(lowX + glassW * 0.1, topAt(lowX + glassW * 0.1))
          ctx.lineTo(lowX + glassW * 0.42, topAt(lowX + glassW * 0.42))
          ctx.lineTo(lowX + glassW * 0.72, baseY)
          ctx.lineTo(lowX + glassW * 0.36, baseY)
          ctx.closePath()
          ctx.fill()

          // Horizontal floor slabs & vertical curtain mullions
          for (const ratio of [0.27, 0.53, 0.77]) {
               const yMid = midTopY + (baseY - midTopY) * ratio
               const yInner = innerTopY + (baseY - innerTopY) * ratio
               ctx.strokeStyle = 'rgba(235, 248, 255, 0.92)'
               ctx.lineWidth = 3.2
               ctx.beginPath()
               ctx.moveTo(midX, yMid)
               ctx.lineTo(innerX, yInner)
               ctx.stroke()

               ctx.strokeStyle = 'rgba(12, 62, 114, 0.45)'
               ctx.lineWidth = 1.2
               ctx.beginPath()
               ctx.moveTo(midX, yMid + 2.2)
               ctx.lineTo(innerX, yInner + 2.2)
               ctx.stroke()
          }
          for (let bay = 1; bay <= 4; bay += 1) {
               const t = bay / 5
               const bx = midX + (innerX - midX) * t
               const byTop = midTopY + (innerTopY - midTopY) * t
               ctx.strokeStyle = 'rgba(164, 232, 255, 0.65)'
               ctx.lineWidth = 1.4
               ctx.beginPath()
               ctx.moveTo(bx, byTop)
               ctx.lineTo(bx, baseY)
               ctx.stroke()
          }
          ctx.restore()

          // Glass wing roof cornice & ground lobby
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.moveTo(midX, midTopY - 4)
          ctx.lineTo(innerX + (isLeft ? 3 : -3), innerTopY - 3)
          ctx.lineTo(innerX + (isLeft ? 3 : -3), innerTopY + 3)
          ctx.lineTo(midX, midTopY + 4)
          ctx.closePath()
          ctx.fill()

          ctx.fillStyle = '#2491d0'
          ctx.beginPath()
          ctx.moveTo(midX, midTopY + 4)
          ctx.lineTo(innerX, innerTopY + 3)
          ctx.lineTo(innerX, innerTopY + 6)
          ctx.lineTo(midX, midTopY + 7)
          ctx.closePath()
          ctx.fill()

          ctx.fillStyle = 'rgba(14, 58, 108, 0.88)'
          ctx.fillRect(lowX + 6, baseY - 19, glassW - 12, 19)
          ctx.fillStyle = 'rgba(136, 228, 255, 0.48)'
          ctx.fillRect(lowX + 10, baseY - 15, glassW - 20, 11)
          ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
          ctx.fillRect(lowX + 2, baseY - 22, glassW - 4, 3)

          // Front white architectural facade
          const wallGrad = ctx.createLinearGradient(outerX, outerTopY, midX, baseY)
          wallGrad.addColorStop(0, '#ffffff')
          wallGrad.addColorStop(0.55, '#eef8fe')
          wallGrad.addColorStop(1, '#cbe3f4')
          ctx.beginPath()
          ctx.moveTo(outerX, outerTopY)
          ctx.lineTo(midX, midTopY)
          ctx.lineTo(midX, baseY)
          ctx.lineTo(outerX, baseY)
          ctx.closePath()
          ctx.fillStyle = wallGrad
          ctx.fill()

          // Blue roof fascia trim
          const roofGrad = ctx.createLinearGradient(outerX, outerTopY - 4, midX, midTopY + 5)
          roofGrad.addColorStop(0, '#218ed0')
          roofGrad.addColorStop(1, '#39ace8')
          ctx.fillStyle = roofGrad
          ctx.beginPath()
          ctx.moveTo(outerX, outerTopY - 4)
          ctx.lineTo(midX + (isLeft ? 2 : -2), midTopY - 4)
          ctx.lineTo(midX + (isLeft ? 2 : -2), midTopY + 5)
          ctx.lineTo(outerX, outerTopY + 6)
          ctx.closePath()
          ctx.fill()

          ctx.fillStyle = 'rgba(164, 236, 255, 0.9)'
          ctx.beginPath()
          ctx.moveTo(outerX, outerTopY - 4)
          ctx.lineTo(midX + (isLeft ? 2 : -2), midTopY - 4)
          ctx.lineTo(midX + (isLeft ? 2 : -2), midTopY - 1.5)
          ctx.lineTo(outerX, outerTopY - 1.5)
          ctx.closePath()
          ctx.fill()

          ctx.strokeStyle = 'rgba(168, 206, 230, 0.9)'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(midX, midTopY)
          ctx.lineTo(midX, baseY)
          ctx.stroke()

          ctx.fillStyle = '#11487e'
          ctx.fillRect(Math.min(outerX, midX), baseY - 9, Math.abs(midX - outerX), 9)

          // Crisp Department Signboard with CIH Logo2
          const panelX = this.sx(isLeft ? 25 : 985)
          const panelY = 41
          const panelW = this.sx(190)
          const panelH = 78

          ctx.save()
          ctx.shadowColor = 'rgba(10, 56, 102, 0.22)'
          ctx.shadowBlur = 10
          ctx.shadowOffsetY = 3
          roundedRectPath(ctx, panelX, panelY, panelW, panelH, 11)
          ctx.fillStyle = '#ffffff'
          ctx.fill()
          ctx.restore()

          roundedRectPath(ctx, panelX, panelY, panelW, panelH, 11)
          ctx.strokeStyle = accentColor
          ctx.lineWidth = 2.4
          ctx.stroke()

          // Soft top accent sheen inside signboard
          roundedRectPath(ctx, panelX + 4, panelY + 4, panelW - 8, 10, 5)
          ctx.fillStyle = isLeft ? 'rgba(20, 154, 132, 0.11)' : 'rgba(30, 102, 164, 0.11)'
          ctx.fill()

          // Draw CIH department logo cleanly unstretched
          const logoCenterX = panelX + 36
          const logoCenterY = panelY + panelH / 2 + 1
          if (this.scene.textures.exists('hospital-dept-logo')) {
               const source = this.scene.textures.get('hospital-dept-logo').getSourceImage() as HTMLImageElement
               if (source && source.width > 0 && source.height > 0) {
                    const maxLogoW = 54
                    const maxLogoH = 50
                    const aspect = source.width / source.height
                    const logoW = aspect >= maxLogoW / maxLogoH ? maxLogoW : maxLogoH * aspect
                    const logoH = logoW / aspect
                    ctx.drawImage(source, logoCenterX - logoW / 2, logoCenterY - logoH / 2, logoW, logoH)
               }
          }

          // Vertical subtle divider between logo and department title
          ctx.strokeStyle = 'rgba(18, 66, 112, 0.14)'
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.moveTo(panelX + 68, panelY + 16)
          ctx.lineTo(panelX + 68, panelY + panelH - 16)
          ctx.stroke()

          // Department name text
          const lines = department.split('\n')
          const textCenterX = panelX + 68 + (panelW - 72) / 2
          const fontSize = lines.length >= 3 ? 11.5 : 13
          const lineHeight = lines.length >= 3 ? 14.5 : 17
          ctx.fillStyle = '#0f365c'
          ctx.font = `800 ${fontSize}px "Segoe UI", Tahoma, Arial, sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          const startTextY = panelY + panelH / 2 - ((lines.length - 1) * lineHeight) / 2 + 1
          lines.forEach((line, idx) => {
               ctx.fillText(line, textCenterX, startTextY + idx * lineHeight)
          })
     }

     private paintTree(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
          ctx.save()
          ctx.translate(x, y)
          ctx.scale(scale, scale)

          // Trunk
          roundedRectPath(ctx, -4.5, -14, 9, 22, 3)
          ctx.fillStyle = '#6c3f1d'
          ctx.fill()

          // Deep canopy
          ctx.fillStyle = '#106e46'
          ctx.beginPath()
          ctx.arc(0, -29, 22, 0, Math.PI * 2)
          ctx.arc(-16, -19, 16, 0, Math.PI * 2)
          ctx.arc(16, -18, 16, 0, Math.PI * 2)
          ctx.fill()

          // Mid foliage
          ctx.fillStyle = '#259e58'
          ctx.beginPath()
          ctx.arc(-4, -31, 16, 0, Math.PI * 2)
          ctx.arc(10, -23, 13, 0, Math.PI * 2)
          ctx.fill()

          // Sunlit crown highlights
          ctx.fillStyle = 'rgba(130, 232, 98, 0.92)'
          ctx.beginPath()
          ctx.arc(-8, -36, 9, 0, Math.PI * 2)
          ctx.arc(6, -30, 6.5, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
     }

     private paintBush(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
          ctx.save()
          ctx.translate(x, y)
          ctx.scale(scale, scale)
          ctx.fillStyle = '#127348'
          ctx.beginPath()
          ctx.arc(-11, -6, 10, 0, Math.PI * 2)
          ctx.arc(11, -6, 10, 0, Math.PI * 2)
          ctx.arc(0, -10, 13, 0, Math.PI * 2)
          ctx.fill()

          ctx.fillStyle = 'rgba(78, 204, 98, 0.95)'
          ctx.beginPath()
          ctx.arc(-4, -12, 6.5, 0, Math.PI * 2)
          ctx.arc(6, -9, 5.5, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
     }

     private paintCornerFoliage(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1) {
          ctx.save()
          ctx.translate(x, y)
          ctx.scale(dir, 1)
          ctx.fillStyle = '#147844'
          ctx.beginPath()
          ctx.arc(8, 8, 24, 0, Math.PI * 2)
          ctx.arc(30, 4, 17, 0, Math.PI * 2)
          ctx.arc(5, 30, 15, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#53c651'
          ctx.beginPath()
          ctx.arc(15, 10, 13, 0, Math.PI * 2)
          ctx.arc(32, 6, 9, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
     }

     private paintCheckeredFlag(ctx: CanvasRenderingContext2D, anchorX: number, dir: -1 | 1) {
          const poleTopY = 18
          const poleBottomY = 74
          const poleTipX = anchorX + dir * 52

          ctx.save()
          // Metallic gold flagpole
          ctx.strokeStyle = '#ffd760'
          ctx.lineWidth = 3
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(anchorX, poleBottomY)
          ctx.lineTo(poleTipX, poleTopY)
          ctx.stroke()

          ctx.fillStyle = '#fff5be'
          ctx.beginPath()
          ctx.arc(poleTipX, poleTopY, 3.6, 0, Math.PI * 2)
          ctx.fill()

          const cols = 4
          const rows = 3
          const cellW = 12
          const cellH = 9.5
          for (let row = 0; row < rows; row += 1) {
               for (let col = 0; col < cols; col += 1) {
                    const x0 = poleTipX + dir * (-col * cellW)
                    const x1 = poleTipX + dir * (-(col + 1) * cellW)
                    const wave0 = Math.sin(col * 0.92) * 3.2
                    const wave1 = Math.sin((col + 1) * 0.92) * 3.2
                    const y0 = poleTopY + 3 + row * cellH + wave0
                    const y1 = poleTopY + 3 + row * cellH + wave1
                    const isLight = (row + col) % 2 === 0
                    ctx.fillStyle = isLight ? '#f8fcff' : '#0f2750'
                    ctx.beginPath()
                    ctx.moveTo(x0, y0)
                    ctx.lineTo(x1, y1)
                    ctx.lineTo(x1, y1 + cellH)
                    ctx.lineTo(x0, y0 + cellH)
                    ctx.closePath()
                    ctx.fill()
               }
          }
          ctx.restore()
     }

     private paintCenterPlaque(ctx: CanvasRenderingContext2D) {
          const cx = this.config.sceneWidth / 2
          const plaqueW = 556
          const plaqueH = 102
          const plaqueX = cx - plaqueW / 2
          const plaqueY = 10

          // Outer ambient drop shadow
          ctx.save()
          ctx.shadowColor = 'rgba(5, 24, 62, 0.36)'
          ctx.shadowBlur = 16
          ctx.shadowOffsetY = 6
          roundedRectPath(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 18)
          const goldRimGrad = ctx.createLinearGradient(plaqueX, plaqueY, plaqueX, plaqueY + plaqueH)
          goldRimGrad.addColorStop(0, '#fff2a8')
          goldRimGrad.addColorStop(0.35, '#ffd452')
          goldRimGrad.addColorStop(0.75, '#f0ae28')
          goldRimGrad.addColorStop(1, '#ffe484')
          ctx.fillStyle = goldRimGrad
          ctx.fill()
          ctx.restore()

          // Deep metallic sapphire face
          const faceX = plaqueX + 6
          const faceY = plaqueY + 6
          const faceW = plaqueW - 12
          const faceH = plaqueH - 12
          roundedRectPath(ctx, faceX, faceY, faceW, faceH, 14)
          const faceGrad = ctx.createLinearGradient(faceX, faceY, faceX, faceY + faceH)
          faceGrad.addColorStop(0, '#1957a5')
          faceGrad.addColorStop(0.45, '#0e3c7c')
          faceGrad.addColorStop(1, '#082657')
          ctx.fillStyle = faceGrad
          ctx.fill()

          // Soft glossy top reflection inside plaque
          ctx.save()
          roundedRectPath(ctx, faceX, faceY, faceW, faceH, 14)
          ctx.clip()
          const glossGrad = ctx.createLinearGradient(faceX, faceY, faceX, faceY + 46)
          glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)')
          glossGrad.addColorStop(1, 'rgba(255, 255, 255, 0)')
          ctx.fillStyle = glossGrad
          ctx.fillRect(faceX, faceY, faceW, 46)
          ctx.restore()

          // Crisp inner highlight border
          roundedRectPath(ctx, faceX + 6, faceY + 6, faceW - 12, faceH - 12, 10)
          ctx.strokeStyle = 'rgba(216, 242, 255, 0.65)'
          ctx.lineWidth = 1.6
          ctx.stroke()

          // Slogan red ribbon
          const ribW = 468
          const ribH = 23
          const ribX = cx - ribW / 2
          const ribY = 80
          roundedRectPath(ctx, ribX, ribY, ribW, ribH, 10)
          const ribGrad = ctx.createLinearGradient(ribX, ribY, ribX, ribY + ribH)
          ribGrad.addColorStop(0, '#f45b67')
          ribGrad.addColorStop(0.6, '#dc3444')
          ribGrad.addColorStop(1, '#b82234')
          ctx.fillStyle = ribGrad
          ctx.fill()

          roundedRectPath(ctx, ribX + 8, ribY + 2.5, ribW - 16, 2, 1)
          ctx.fillStyle = 'rgba(255, 224, 118, 0.82)'
          ctx.fill()

          // Main Title "ĐƯỜNG ĐUA MAY MẮN" with rich gold gradient & crisp outline
          ctx.save()
          ctx.font = '900 30px "Segoe UI", Tahoma, Arial, sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.lineJoin = 'round'
          ctx.shadowColor = 'rgba(4, 20, 52, 0.68)'
          ctx.shadowBlur = 6
          ctx.shadowOffsetY = 3
          ctx.strokeStyle = '#6c3114'
          ctx.lineWidth = 7.5
          ctx.strokeText('ĐƯỜNG ĐUA MAY MẮN', cx, 49)

          const titleGrad = ctx.createLinearGradient(0, 32, 0, 64)
          titleGrad.addColorStop(0, '#fffce6')
          titleGrad.addColorStop(0.45, '#ffea8e')
          titleGrad.addColorStop(1, '#f9be3a')
          ctx.fillStyle = titleGrad
          ctx.fillText('ĐƯỜNG ĐUA MAY MẮN', cx, 49)
          ctx.restore()

          // Slogan text
          ctx.save()
          ctx.font = '800 11px "Segoe UI", Tahoma, Arial, sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.strokeStyle = '#8b1c2a'
          ctx.lineWidth = 3
          ctx.strokeText('CHUNG MỘT HÀNH TRÌNH · VỮNG BƯỚC TƯƠNG LAI', cx, 92)
          ctx.fillStyle = '#ffffff'
          ctx.fillText('CHUNG MỘT HÀNH TRÌNH · VỮNG BƯỚC TƯƠNG LAI', cx, 92)
          ctx.restore()

          // Counter pill backdrop (text is updated dynamically via Phaser.Text)
          const pillW = 232
          const pillH = 24
          const pillX = cx - pillW / 2
          const pillY = 117
          ctx.save()
          ctx.shadowColor = 'rgba(4, 20, 54, 0.35)'
          ctx.shadowBlur = 8
          ctx.shadowOffsetY = 2
          roundedRectPath(ctx, pillX, pillY, pillW, pillH, 12)
          const pillGrad = ctx.createLinearGradient(pillX, pillY, pillX, pillY + pillH)
          pillGrad.addColorStop(0, '#0d4182')
          pillGrad.addColorStop(1, '#072756')
          ctx.fillStyle = pillGrad
          ctx.fill()
          ctx.restore()

          roundedRectPath(ctx, pillX, pillY, pillW, pillH, 12)
          ctx.strokeStyle = '#ffd45e'
          ctx.lineWidth = 1.6
          ctx.stroke()
     }

     private paintTrackHousingAndAsphalt(ctx: CanvasRenderingContext2D) {
          const g = this.getTrackGeometry()
          const { frameX, frameY, frameW, frameH, surfaceX, surfaceY, surfaceW, surfaceH } = g

          // Dark metallic outer stadium bezel
          roundedRectPath(ctx, frameX - 2, frameY - 2, frameW + 4, frameH + 4, 14)
          const bezelGrad = ctx.createLinearGradient(0, frameY, 0, frameY + frameH)
          bezelGrad.addColorStop(0, '#0d2958')
          bezelGrad.addColorStop(0.5, '#071734')
          bezelGrad.addColorStop(1, '#0b224a')
          ctx.fillStyle = bezelGrad
          ctx.fill()

          // Main dark midnight-slate racing asphalt surface
          ctx.save()
          roundedRectPath(ctx, surfaceX, surfaceY, surfaceW, surfaceH, 10)
          ctx.clip()

          const asphaltGrad = ctx.createLinearGradient(0, surfaceY, 0, surfaceY + surfaceH)
          asphaltGrad.addColorStop(0, '#0d2449')
          asphaltGrad.addColorStop(0.16, '#13305e')
          asphaltGrad.addColorStop(0.5, '#16386b')
          asphaltGrad.addColorStop(0.84, '#112c56')
          asphaltGrad.addColorStop(1, '#0a1c3b')
          ctx.fillStyle = asphaltGrad
          ctx.fillRect(surfaceX, surfaceY, surfaceW, surfaceH)

          // Soft overhead stadium floodlight pools across the track
          const poolXs = [360, 700, 1040]
          for (const px of poolXs) {
               const pool = ctx.createRadialGradient(px, surfaceY + surfaceH * 0.45, 24, px, surfaceY + surfaceH * 0.48, 290)
               pool.addColorStop(0, 'rgba(92, 198, 255, 0.095)')
               pool.addColorStop(0.55, 'rgba(46, 134, 218, 0.04)')
               pool.addColorStop(1, 'rgba(10, 30, 68, 0)')
               ctx.fillStyle = pool
               ctx.fillRect(surfaceX, surfaceY, surfaceW, surfaceH)
          }

          // Subtle procedural micro-grain & rubber wear streaks (tactile asphalt realism)
          let seed = 13379
          const nextRand = () => {
               seed = (seed * 16807) % 2147483647
               return (seed - 1) / 2147483646
          }
          for (let i = 0; i < 2400; i += 1) {
               const gx = surfaceX + nextRand() * surfaceW
               const gy = surfaceY + nextRand() * surfaceH
               const bright = nextRand() > 0.5
               ctx.fillStyle = bright ? 'rgba(186, 226, 255, 0.036)' : 'rgba(4, 12, 28, 0.075)'
               ctx.fillRect(gx, gy, 1.6, 1.6)
          }
          // Fine horizontal tire-grip sheen lines
          for (let i = 0; i < 38; i += 1) {
               const sy = surfaceY + 18 + (i / 37) * (surfaceH - 36)
               ctx.fillStyle = i % 2 === 0 ? 'rgba(140, 214, 255, 0.018)' : 'rgba(4, 12, 30, 0.035)'
               ctx.fillRect(surfaceX, sy, surfaceW, 2)
          }

          // Top & bottom recessed stadium edge shadows
          const topShadow = ctx.createLinearGradient(0, surfaceY, 0, surfaceY + 26)
          topShadow.addColorStop(0, 'rgba(3, 10, 26, 0.45)')
          topShadow.addColorStop(1, 'rgba(3, 10, 26, 0)')
          ctx.fillStyle = topShadow
          ctx.fillRect(surfaceX, surfaceY, surfaceW, 26)

          const botShadow = ctx.createLinearGradient(0, surfaceY + surfaceH - 26, 0, surfaceY + surfaceH)
          botShadow.addColorStop(0, 'rgba(3, 10, 26, 0)')
          botShadow.addColorStop(1, 'rgba(3, 10, 26, 0.48)')
          ctx.fillStyle = botShadow
          ctx.fillRect(surfaceX, surfaceY + surfaceH - 26, surfaceW, 26)

          ctx.restore()

          // Crisp inner track rim accent
          roundedRectPath(ctx, surfaceX + 0.5, surfaceY + 0.5, surfaceW - 1, surfaceH - 1, 9.5)
          ctx.strokeStyle = 'rgba(104, 216, 255, 0.36)'
          ctx.lineWidth = 1.4
          ctx.stroke()
     }

     private paintTrackMarkings(ctx: CanvasRenderingContext2D) {
          const g = this.getTrackGeometry()
          const { surfaceX, surfaceW, surfaceTop, surfaceBottom } = g
          const startLine = this.config.startLineX
          const finishLine = this.config.finishLineX
          const trackLeft = startLine + 16
          const trackRight = finishLine - 18
          const playableTop = surfaceTop + 10
          const playableBottom = surfaceBottom - 10
          const playableH = playableBottom - playableTop
          const midY = (playableTop + playableBottom) / 2

          // 1. Sleek night-circuit curb shoulder strips along top & bottom inner boundaries
          const curbH = 6
          const curbSegW = 28
          for (let x = surfaceX + 10; x < surfaceX + surfaceW - 10; x += curbSegW) {
               const segIdx = Math.floor((x - surfaceX) / curbSegW)
               const isAccent = segIdx % 2 === 0
               const segW = Math.min(curbSegW - 2, surfaceX + surfaceW - 10 - x)
               ctx.fillStyle = isAccent ? 'rgba(62, 206, 255, 0.28)' : 'rgba(235, 248, 255, 0.14)'
               ctx.fillRect(x, surfaceTop, segW, curbH)
               ctx.fillRect(x, surfaceBottom - curbH, segW, curbH)
          }

          // Crisp luminous top & bottom racing edge lines
          ctx.strokeStyle = 'rgba(155, 230, 255, 0.34)'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.moveTo(surfaceX + 8, playableTop)
          ctx.lineTo(surfaceX + surfaceW - 8, playableTop)
          ctx.moveTo(surfaceX + 8, playableBottom)
          ctx.lineTo(surfaceX + surfaceW - 8, playableBottom)
          ctx.stroke()

          // 2. Clean HORIZONTAL dashed pace lines (free-form decorative guides, zero perspective warp)
          const rowCount = 6
          for (let i = 1; i < rowCount; i += 1) {
               const ly = playableTop + (playableH * i) / rowCount
               const isCenter = i === 3
               ctx.save()
               ctx.strokeStyle = isCenter
                    ? 'rgba(198, 238, 255, 0.26)'
                    : 'rgba(126, 208, 255, 0.13)'
               ctx.lineWidth = isCenter ? 2.2 : 1.3
               ctx.setLineDash(isCenter ? [26, 20] : [18, 26])
               ctx.beginPath()
               ctx.moveTo(trackLeft, ly)
               ctx.lineTo(trackRight, ly)
               ctx.stroke()
               ctx.restore()
          }

          // 3. Distance sector markers (250M, 500M, 750M) subtly painted onto the asphalt
          const sectors = [
               { ratio: 0.25, label: '250M' },
               { ratio: 0.5, label: '500M' },
               { ratio: 0.75, label: '750M' },
          ]
          for (const sector of sectors) {
               const sx = startLine + (finishLine - startLine) * sector.ratio
               ctx.save()
               ctx.strokeStyle = 'rgba(138, 214, 255, 0.11)'
               ctx.lineWidth = 1.2
               ctx.setLineDash([6, 10])
               ctx.beginPath()
               ctx.moveTo(sx, playableTop + 4)
               ctx.lineTo(sx, playableBottom - 4)
               ctx.stroke()
               ctx.setLineDash([])

               // Crisp painted distance tags near top & bottom shoulders
               ctx.font = '800 10px "Segoe UI", Tahoma, Arial, sans-serif'
               ctx.fillStyle = 'rgba(186, 232, 255, 0.44)'
               ctx.textAlign = 'center'
               ctx.textBaseline = 'middle'
               ctx.fillText(sector.label, sx, playableTop + 14)
               ctx.fillText(sector.label, sx, playableBottom - 14)
               ctx.restore()
          }

          // 4. Center CIH Hospital Championship Watermark painted subtly onto asphalt
          const emblemX = startLine + (finishLine - startLine) * 0.5
          ctx.save()
          ctx.translate(emblemX, midY)
          // Subtle outer stadium ring
          ctx.strokeStyle = 'rgba(116, 212, 255, 0.085)'
          ctx.lineWidth = 2.5
          ctx.beginPath()
          ctx.arc(0, 0, 56, 0, Math.PI * 2)
          ctx.stroke()

          ctx.strokeStyle = 'rgba(116, 212, 255, 0.055)'
          ctx.lineWidth = 1.2
          ctx.beginPath()
          ctx.arc(0, 0, 44, 0, Math.PI * 2)
          ctx.stroke()

          // Medical cross watermark
          ctx.fillStyle = 'rgba(116, 212, 255, 0.08)'
          roundedRectPath(ctx, -22, -7.5, 44, 15, 4)
          ctx.fill()
          roundedRectPath(ctx, -7.5, -22, 15, 44, 4)
          ctx.fill()
          ctx.restore()
     }

     private paintStartAndFinishZones(ctx: CanvasRenderingContext2D) {
          const g = this.getTrackGeometry()
          const { surfaceX, surfaceTop, surfaceBottom } = g
          const startLine = this.config.startLineX
          const finishLine = this.config.finishLineX
          const stripH = surfaceBottom - surfaceTop

          // --- START ZONE ---
          const startStripW = 22
          const startStripX = startLine - startStripW / 2

          // Subtle staging bay tint behind start line
          const bayGrad = ctx.createLinearGradient(surfaceX, 0, startStripX, 0)
          bayGrad.addColorStop(0, 'rgba(20, 68, 128, 0.36)')
          bayGrad.addColorStop(1, 'rgba(32, 92, 156, 0.14)')
          ctx.fillStyle = bayGrad
          ctx.fillRect(surfaceX + 2, surfaceTop, startStripX - surfaceX - 2, stripH)

          // Painted starting grid brackets in staging bay
          ctx.strokeStyle = 'rgba(255, 226, 122, 0.18)'
          ctx.lineWidth = 1.8
          for (let i = 0; i < 5; i += 1) {
               const by = surfaceTop + 42 + (i * (stripH - 84)) / 4
               ctx.beginPath()
               ctx.moveTo(startStripX - 38, by - 14)
               ctx.lineTo(startStripX - 18, by - 14)
               ctx.lineTo(startStripX - 18, by + 14)
               ctx.lineTo(startStripX - 38, by + 14)
               ctx.stroke()
          }

          // Start strip dark crisp backing
          ctx.fillStyle = 'rgba(7, 22, 50, 0.96)'
          ctx.fillRect(startStripX - 2, surfaceTop, startStripW + 4, stripH)

          // Crisp alternating gold & bright white blocks
          const startCellH = 14
          const startRows = Math.ceil(stripH / startCellH)
          for (let row = 0; row < startRows; row += 1) {
               const sy = surfaceTop + row * startCellH
               const sh = Math.min(startCellH, surfaceBottom - sy)
               const isGold = row % 2 === 0
               ctx.fillStyle = isGold ? '#ffd84d' : '#f4fbff'
               ctx.fillRect(startStripX, sy, startStripW / 2, sh)
               ctx.fillStyle = isGold ? '#f4fbff' : '#ffd84d'
               ctx.fillRect(startStripX + startStripW / 2, sy, startStripW / 2, sh)
          }

          // Solid outer gold (left) & cyan (right) start borders
          ctx.strokeStyle = '#ffd44d'
          ctx.lineWidth = 2.4
          ctx.beginPath()
          ctx.moveTo(startStripX - 2, surfaceTop)
          ctx.lineTo(startStripX - 2, surfaceBottom)
          ctx.stroke()

          ctx.strokeStyle = '#5eeeff'
          ctx.beginPath()
          ctx.moveTo(startStripX + startStripW + 2, surfaceTop)
          ctx.lineTo(startStripX + startStripW + 2, surfaceBottom)
          ctx.stroke()

          // Top START Gantry Plaque (with space for 3 live countdown signal lamps)
          const startPlaqueW = 114
          const startPlaqueH = 24
          const startPlaqueX = startLine - startPlaqueW / 2
          const startPlaqueY = surfaceTop - 25
          ctx.save()
          ctx.shadowColor = 'rgba(4, 16, 42, 0.55)'
          ctx.shadowBlur = 8
          ctx.shadowOffsetY = 2
          roundedRectPath(ctx, startPlaqueX, startPlaqueY, startPlaqueW, startPlaqueH, 8)
          const spGrad = ctx.createLinearGradient(0, startPlaqueY, 0, startPlaqueY + startPlaqueH)
          spGrad.addColorStop(0, '#12316b')
          spGrad.addColorStop(1, '#081b40')
          ctx.fillStyle = spGrad
          ctx.fill()
          ctx.restore()

          roundedRectPath(ctx, startPlaqueX, startPlaqueY, startPlaqueW, startPlaqueH, 8)
          ctx.strokeStyle = '#ffd452'
          ctx.lineWidth = 2
          ctx.stroke()

          ctx.fillStyle = '#ffe985'
          ctx.font = '900 11.5px "Segoe UI", Tahoma, Arial, sans-serif'
          ctx.textAlign = 'left'
          ctx.textBaseline = 'middle'
          ctx.fillText('START', startPlaqueX + 11, startPlaqueY + startPlaqueH / 2 + 0.5)

          // --- FINISH ZONE ---
          const checkerSize = 12
          const finishW = checkerSize * 2
          const finishX = finishLine - finishW / 2

          // Subtle celebration run-off tint behind finish
          const runoffGrad = ctx.createLinearGradient(finishX + finishW, 0, this.config.sceneWidth - 12, 0)
          runoffGrad.addColorStop(0, 'rgba(38, 128, 210, 0.16)')
          runoffGrad.addColorStop(1, 'rgba(10, 32, 72, 0.25)')
          ctx.fillStyle = runoffGrad
          ctx.fillRect(finishX + finishW, surfaceTop, this.config.sceneWidth - 14 - (finishX + finishW), stripH)

          // Crisp checkered finish strip
          ctx.fillStyle = '#f5fbff'
          ctx.fillRect(finishX, surfaceTop, finishW, stripH)
          const finishRows = Math.ceil(stripH / checkerSize)
          for (let row = 0; row < finishRows; row += 1) {
               for (let col = 0; col < 2; col += 1) {
                    if ((row + col) % 2 === 0) {
                         const fy = surfaceTop + row * checkerSize
                         ctx.fillStyle = '#0a1e42'
                         ctx.fillRect(
                              finishX + col * checkerSize,
                              fy,
                              checkerSize,
                              Math.min(checkerSize, surfaceBottom - fy),
                         )
                    }
               }
          }

          // Twin finish rails
          ctx.strokeStyle = '#5eeeff'
          ctx.lineWidth = 2.2
          ctx.beginPath()
          ctx.moveTo(finishX - 2, surfaceTop)
          ctx.lineTo(finishX - 2, surfaceBottom)
          ctx.stroke()

          ctx.strokeStyle = '#ffd452'
          ctx.beginPath()
          ctx.moveTo(finishX + finishW + 2, surfaceTop)
          ctx.lineTo(finishX + finishW + 2, surfaceBottom)
          ctx.stroke()

          // Top FINISH Gantry Plaque
          const finishPlaqueW = 96
          const finishPlaqueH = 24
          const finishPlaqueX = finishLine - finishPlaqueW / 2
          const finishPlaqueY = surfaceTop - 25
          ctx.save()
          ctx.shadowColor = 'rgba(4, 16, 42, 0.55)'
          ctx.shadowBlur = 8
          ctx.shadowOffsetY = 2
          roundedRectPath(ctx, finishPlaqueX, finishPlaqueY, finishPlaqueW, finishPlaqueH, 8)
          const fpGrad = ctx.createLinearGradient(0, finishPlaqueY, 0, finishPlaqueY + finishPlaqueH)
          fpGrad.addColorStop(0, '#143878')
          fpGrad.addColorStop(1, '#081b40')
          ctx.fillStyle = fpGrad
          ctx.fill()
          ctx.restore()

          roundedRectPath(ctx, finishPlaqueX, finishPlaqueY, finishPlaqueW, finishPlaqueH, 8)
          ctx.strokeStyle = '#5eeeff'
          ctx.lineWidth = 2
          ctx.stroke()

          ctx.fillStyle = '#ffffff'
          ctx.font = '900 11.5px "Segoe UI", Tahoma, Arial, sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('FINISH', finishLine, finishPlaqueY + finishPlaqueH / 2 + 0.5)
     }

     private paintBottomApron(ctx: CanvasRenderingContext2D) {
          const { w, h, boardBottom } = this.getTrackGeometry()
          const apronH = h - boardBottom

          ctx.fillStyle = '#eef7ff'
          ctx.fillRect(0, boardBottom, w, apronH)

          const tileW = 24
          const halfH = apronH / 2
          for (let x = 0; x < w; x += tileW) {
               const idx = Math.floor(x / tileW)
               ctx.fillStyle = '#0a1e46'
               if (idx % 2 === 0) {
                    ctx.fillRect(x, boardBottom, tileW / 2, halfH)
                    ctx.fillRect(x + tileW / 2, boardBottom + halfH, tileW / 2, halfH)
               } else {
                    ctx.fillRect(x + tileW / 2, boardBottom, tileW / 2, halfH)
                    ctx.fillRect(x, boardBottom + halfH, tileW / 2, halfH)
               }
          }

          // Top bevel highlight & subtle bottom shade on checkered apron
          const bevel = ctx.createLinearGradient(0, boardBottom, 0, h)
          bevel.addColorStop(0, 'rgba(255, 255, 255, 0.28)')
          bevel.addColorStop(0.25, 'rgba(255, 255, 255, 0)')
          bevel.addColorStop(1, 'rgba(4, 12, 32, 0.35)')
          ctx.fillStyle = bevel
          ctx.fillRect(0, boardBottom, w, apronH)
     }

     private drawAnimatedOverlay(state: TrackAnimationState) {
          const gfx = this.dynamicGraphics
          const glow = this.ledGlowGraphics
          const g = this.getTrackGeometry()
          const { surfaceTop, surfaceBottom } = g
          const startLine = this.config.startLineX
          const finishLine = this.config.finishLineX
          const clock = this.clock

          gfx.clear()
          glow.clear()

          // 1. Vibrant Dazzling Festival Rainbow LED Perimeter Rail (true optical ADD bloom)
          const pts = this.perimeterPoints
          const total = pts.length
          for (let i = 0; i < total; i += 1) {
               const p0 = pts[i]
               const p1 = pts[(i + 1) % total]
               const phase = ((i / total - clock * 0.2) % 1 + 1) % 1
               const color = this.samplePerimeterLedColor(phase)

               // Rich multi-layer additive bloom + vivid neon tube + crisp plasma core
               glow.lineStyle(26, color, 0.14).lineBetween(p0.x, p0.y, p1.x, p1.y)
               glow.lineStyle(14, color, 0.3).lineBetween(p0.x, p0.y, p1.x, p1.y)
               glow.lineStyle(6.2, color, 0.92).lineBetween(p0.x, p0.y, p1.x, p1.y)
               glow.lineStyle(2.2, 0xffffff, 0.88).lineBetween(p0.x, p0.y, p1.x, p1.y)

               // Crisp pulsing festival LED star-nodes around the perimeter
               if (i % 7 === 0) {
                    const pulse = 0.5 + 0.5 * Math.sin(clock * 6.5 + i * 0.65)
                    const flareR = 7 + 7 * pulse
                    glow.fillStyle(color, 0.24 * pulse).fillCircle(p0.x, p0.y, flareR * 1.4)
                    glow.fillStyle(color, 0.58 * pulse).fillCircle(p0.x, p0.y, flareR * 0.55)
                    glow.fillStyle(0xffffff, 0.95 * pulse).fillCircle(p0.x, p0.y, 2.3)
                    // 4-point diamond light glint
                    const arm = 4.5 + 5.5 * pulse
                    glow.lineStyle(1.4, 0xffffff, 0.75 * pulse)
                         .lineBetween(p0.x - arm, p0.y, p0.x + arm, p0.y)
                         .lineBetween(p0.x, p0.y - arm, p0.x, p0.y + arm)
               }
          }

          // High-energy chasing comet glints gliding smoothly along the LED frame
          for (let glint = 0; glint < 6; glint += 1) {
               const phasePos = (((clock * 0.28 + glint / 6) % 1) + 1) % 1
               const idx = Math.floor(phasePos * total)
               const pt = pts[idx]
               const col = this.samplePerimeterLedColor(((phasePos - clock * 0.2) % 1 + 1) % 1)
               glow.fillStyle(col, 0.34).fillCircle(pt.x, pt.y, 15)
               glow.fillStyle(0xffffff, 0.95).fillCircle(pt.x, pt.y, 3.4)
          }

          // 2. Vivid Colorful Forward-Only Directional Floor Pace Chevrons (strictly left-to-right >>>>)
          const drawForwardChevrons = (startX: number, y: number, count: number, hueStart: number) => {
               for (let c = 0; c < count; c += 1) {
                    const cx = startX + c * 14
                    const wave = ((c - clock * 7.5) % count + count) % count
                    const alpha = Math.max(0.18, (1 - wave / count) * 0.85)
                    const colPhase = ((hueStart + c * 0.11 - clock * 0.24) % 1 + 1) % 1
                    const color = this.samplePerimeterLedColor(colPhase)
                    const tip = cx + 6
                    const tail = cx - 4.5
                    glow.lineStyle(8, color, alpha * 0.24)
                         .lineBetween(tail, y - 6.5, tip, y)
                         .lineBetween(tail, y + 6.5, tip, y)
                    glow.lineStyle(3.2, color, alpha * 0.92)
                         .lineBetween(tail, y - 6.5, tip, y)
                         .lineBetween(tail, y + 6.5, tip, y)
                    glow.lineStyle(1.3, 0xffffff, alpha * 0.82)
                         .lineBetween(tail, y - 6.5, tip, y)
                         .lineBetween(tail, y + 6.5, tip, y)
               }
          }

          const playableTop = surfaceTop + 14
          const playableBottom = surfaceBottom - 14
          const playableH = playableBottom - playableTop
          // Launch zone vivid rainbow chevrons
          drawForwardChevrons(startLine + 30, playableTop + playableH * 0.16, 4, 0.0)
          drawForwardChevrons(startLine + 30, playableTop + playableH * 0.5, 4, 0.33)
          drawForwardChevrons(startLine + 30, playableTop + playableH * 0.84, 4, 0.66)
          // Mid & Final-stretch forward chevrons
          drawForwardChevrons(finishLine - 310, playableTop + playableH * 0.24, 5, 0.15)
          drawForwardChevrons(finishLine - 310, playableTop + playableH * 0.76, 5, 0.58)

          // 3. Live START Countdown Traffic Signal Lamps (crisp dark bezels + vibrant glowing lenses)
          const startPlaqueX = startLine - 57
          const startPlaqueY = surfaceTop - 25
          const lampY = startPlaqueY + 12
          const lampXs = [startPlaqueX + 66, startPlaqueX + 82, startPlaqueX + 98]

          const activeLampColors = this.getCountdownLampColors(state.phase, state.countdownLabel)
          for (let i = 0; i < 3; i += 1) {
               const lx = lampXs[i]
               const col = activeLampColors[i]
               gfx.fillStyle(0x051126, 0.96).fillCircle(lx, lampY, 5.6)
               if (col !== null) {
                    glow.fillStyle(col, 0.45).fillCircle(lx, lampY, 12)
                    gfx.fillStyle(col, 1).fillCircle(lx, lampY, 4.3)
                    gfx.fillStyle(0xffffff, 0.85).fillCircle(lx - 1.1, lampY - 1.1, 1.5)
               } else {
                    gfx.fillStyle(0x223b66, 0.75).fillCircle(lx, lampY, 3.8)
               }
          }

          // Vibrant Start Line gold & cyan LED rails + plaque border glow
          const startPulse = 0.28 + 0.14 * Math.sin(clock * 5.6)
          glow.lineStyle(14, 0xffd84d, startPulse * 0.45).lineBetween(startLine - 13, surfaceTop, startLine - 13, surfaceBottom)
          glow.lineStyle(4.5, 0xffe46b, startPulse * 1.4).lineBetween(startLine - 13, surfaceTop, startLine - 13, surfaceBottom)
          glow.lineStyle(14, 0x22eeff, startPulse * 0.45).lineBetween(startLine + 13, surfaceTop, startLine + 13, surfaceBottom)
          glow.lineStyle(4.5, 0x5ef6ff, startPulse * 1.4).lineBetween(startLine + 13, surfaceTop, startLine + 13, surfaceBottom)
          glow.lineStyle(9, 0xffd452, 0.28 + 0.12 * Math.sin(clock * 6))
               .strokeRoundedRect(startPlaqueX - 2, startPlaqueY - 2, 118, 28, 9)

          // 4. Dazzling Multi-Color FINISH Arch Neon & Celebratory Sparkle Orbs
          const homeStretch = state.phase === 'racing' && state.leaderProgress > 0.72
          const finishBoost = state.phase === 'finished' ? 1.45 : homeStretch ? 1.25 : 0.95
          const shimmer = (0.34 + 0.16 * Math.sin(clock * (homeStretch ? 9 : 5.5))) * finishBoost
          const colA = this.samplePerimeterLedColor(((0.02 - clock * 0.28) % 1 + 1) % 1)
          const colB = this.samplePerimeterLedColor(((0.52 - clock * 0.28) % 1 + 1) % 1)
          const colC = this.samplePerimeterLedColor(((0.76 - clock * 0.28) % 1 + 1) % 1)

          // Luminous finish beam & twin glowing neon rails
          glow.lineStyle(24, colA, shimmer * 0.36).lineBetween(finishLine, surfaceTop, finishLine, surfaceBottom)
          glow.lineStyle(12, colA, shimmer * 0.42).lineBetween(finishLine - 14, surfaceTop, finishLine - 14, surfaceBottom)
          glow.lineStyle(4.2, colA, Math.min(1, shimmer * 1.5)).lineBetween(finishLine - 14, surfaceTop, finishLine - 14, surfaceBottom)
          glow.lineStyle(1.6, 0xffffff, 0.85).lineBetween(finishLine - 14, surfaceTop, finishLine - 14, surfaceBottom)
          glow.lineStyle(12, colB, shimmer * 0.42).lineBetween(finishLine + 14, surfaceTop, finishLine + 14, surfaceBottom)
          glow.lineStyle(4.2, colB, Math.min(1, shimmer * 1.5)).lineBetween(finishLine + 14, surfaceTop, finishLine + 14, surfaceBottom)
          glow.lineStyle(1.6, 0xffffff, 0.85).lineBetween(finishLine + 14, surfaceTop, finishLine + 14, surfaceBottom)

          // Dazzling multi-ring FINISH plaque neon halo
          const finishPlaqueX = finishLine - 48
          const finishPlaqueY = surfaceTop - 25
          glow.lineStyle(16, colA, 0.22 * finishBoost).strokeRoundedRect(finishPlaqueX - 4, finishPlaqueY - 4, 104, 32, 11)
          glow.lineStyle(8, colB, 0.48 * finishBoost).strokeRoundedRect(finishPlaqueX - 2, finishPlaqueY - 2, 100, 28, 9)
          glow.lineStyle(3.2, colC, 0.96).strokeRoundedRect(finishPlaqueX, finishPlaqueY, 96, 24, 8)
          glow.lineStyle(1.4, 0xffffff, 0.9).strokeRoundedRect(finishPlaqueX + 1, finishPlaqueY + 1, 94, 22, 7)

          // Vibrant angled finish spotlights
          const spotAlpha = state.phase === 'finished' ? 0.2 : homeStretch ? 0.14 : 0.08
          glow.fillStyle(colB, spotAlpha).fillTriangle(
               finishLine + 12, surfaceTop,
               finishLine - 98, surfaceTop + 130,
               finishLine - 22, surfaceTop + 130,
          )
          glow.fillStyle(colA, spotAlpha).fillTriangle(
               finishLine + 12, surfaceBottom,
               finishLine - 98, surfaceBottom - 130,
               finishLine - 22, surfaceBottom - 130,
          )

          // Floating colorful festival LED orbs along the finish run-off zone
          const orbColors = [0x00f5ff, 0xff38e6, 0xffdd22, 0x22ff88, 0xff4d6d]
          for (let sp = 0; sp < 10; sp += 1) {
               const sy = surfaceTop + 18 + ((surfaceBottom - surfaceTop - 36) * sp) / 9
               const sx = finishLine + 27 + Math.sin(clock * 3.8 + sp * 1.7) * 7
               const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(clock * 7.5 + sp * 1.3))
               const oc = orbColors[sp % orbColors.length]
               glow.fillStyle(oc, 0.28 * pulse).fillCircle(sx, sy, 10)
               glow.fillStyle(oc, 0.8 * pulse).fillCircle(sx, sy, 4.4)
               glow.fillStyle(0xffffff, 0.95 * pulse).fillCircle(sx, sy, 1.8)
          }
     }

     private getCountdownLampColors(phase: RacePhase, label: string): [number | null, number | null, number | null] {
          if (phase === 'racing' || label === 'GO!') {
               return [0x34f58c, 0x34f58c, 0x34f58c]
          }
          if (phase === 'countdown') {
               if (label === '3') return [0xff4b5c, null, null]
               if (label === '2') return [0xff4b5c, 0xff4b5c, null]
               if (label === '1') return [0xffbe3b, 0xffbe3b, 0xffbe3b]
          }
          return [null, null, null]
     }

     private samplePerimeterLedColor(t: number): number {
          // Vivid High-Saturation Festival Rainbow Spectrum for prominent, eye-catching stage LEDs
          const stops = [
               { t: 0.0, r: 0, g: 245, b: 255 },    // Electric Cyan
               { t: 0.17, r: 32, g: 255, b: 140 },  // Neon Emerald
               { t: 0.34, r: 255, g: 224, b: 40 },  // Brilliant Gold
               { t: 0.52, r: 255, g: 64, b: 108 },  // Hot Coral-Red
               { t: 0.7, r: 255, g: 58, b: 232 },   // Neon Magenta
               { t: 0.86, r: 124, g: 92, b: 255 },  // Vivid Electric Violet
               { t: 1.0, r: 0, g: 245, b: 255 },    // Loop to Electric Cyan
          ]
          for (let i = 0; i < stops.length - 1; i += 1) {
               const a = stops[i]
               const b = stops[i + 1]
               if (t >= a.t && t <= b.t) {
                    const u = (t - a.t) / (b.t - a.t)
                    const r = Math.round(a.r + (b.r - a.r) * u)
                    const g = Math.round(a.g + (b.g - a.g) * u)
                    const bl = Math.round(a.b + (b.b - a.b) * u)
                    return (r << 16) | (g << 8) | bl
               }
          }
          return 0x00f5ff
     }
}
