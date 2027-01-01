import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type Phaser from 'phaser'
import type { Racer } from '../types'
import type { RaceCallbacks, RaceScene, StartRaceOptions } from './RaceScene'

export interface RaceCanvasHandle {
     startRace: (options: StartRaceOptions) => void
     togglePause: () => void
     resetRace: () => void
     setRacers: (racers: Racer[]) => void
     setSpeed: (speed: number) => void
}

interface RaceCanvasProps {
     onReady: (ready: boolean) => void
     callbacks: RaceCallbacks
     racers: Racer[]
     showNames: boolean
     showNumbers: boolean
}

const RaceCanvas = forwardRef<RaceCanvasHandle, RaceCanvasProps>(function RaceCanvas(
     { onReady, callbacks, racers, showNames, showNumbers },
     ref,
) {
     const hostRef = useRef<HTMLDivElement>(null)
     const sceneRef = useRef<RaceScene | null>(null)
     const [loadError, setLoadError] = useState(false)
     const callbacksRef = useRef(callbacks)
     const racersRef = useRef(racers)
     const displayOptionsRef = useRef({ showNames, showNumbers })
     callbacksRef.current = callbacks
     racersRef.current = racers
     displayOptionsRef.current = { showNames, showNumbers }

     useImperativeHandle(ref, () => ({
          startRace: (options) => sceneRef.current?.startRace(options),
          togglePause: () => sceneRef.current?.togglePause(),
          resetRace: () => sceneRef.current?.resetRace(),
          setRacers: (nextRacers) => sceneRef.current?.setRacers(nextRacers),
          setSpeed: (speed) => sceneRef.current?.setSpeed(speed),
     }), [])

     useEffect(() => {
          const host = hostRef.current
          if (!host) return
          let disposed = false
          let game: Phaser.Game | null = null
          const refreshLayout = () => sceneRef.current?.refreshLayout()
          window.addEventListener('resize', refreshLayout)
          const initializeGame = async () => {
               try {
                    const [{ default: Phaser }, { RaceScene, RACE_SCENE_HEIGHT, RACE_SCENE_WIDTH }] = await Promise.all([
                         import('phaser'),
                         import('./RaceScene'),
                    ])
                    if (disposed) return
     const displayWidth = Math.min(
          host.clientWidth || window.innerWidth,
          Math.max(1, window.innerHeight - 64) * RACE_SCENE_WIDTH / RACE_SCENE_HEIGHT,
     )
                    const renderScale = Math.max(
                         1,
                         Math.min(2, displayWidth / RACE_SCENE_WIDTH * (window.devicePixelRatio || 1)),
                    )
                    const renderWidth = Math.round(RACE_SCENE_WIDTH * renderScale)
                    const renderHeight = Math.round(RACE_SCENE_HEIGHT * renderScale)
                    const scene = new RaceScene((readyScene) => {
                         if (disposed) return
                         sceneRef.current = readyScene
                         sceneRef.current.setCallbacks({
                              onPhaseChange: (phase) => callbacksRef.current.onPhaseChange(phase),
                              onCountdown: (label) => callbacksRef.current.onCountdown(label),
                              onWinner: (results, seed) => callbacksRef.current.onWinner(results, seed),
                              onSeed: (seed) => callbacksRef.current.onSeed(seed),
                              getCountdownAudioTime: () => callbacksRef.current.getCountdownAudioTime?.() ?? null,
                         })
                         sceneRef.current.setRacers(racersRef.current)
                         sceneRef.current.setDisplayOptions(
                              displayOptionsRef.current.showNames,
                              displayOptionsRef.current.showNumbers,
                         )
                         onReady(true)
                    })
                    game = new Phaser.Game({
                         type: Phaser.AUTO,
                         width: renderWidth,
                         height: renderHeight,
                         parent: host,
                         backgroundColor: '#071b3e',
                         transparent: false,
                         render: { antialias: true, roundPixels: false },
                         scale: { mode: Phaser.Scale.NONE, width: renderWidth, height: renderHeight },
                         scene: [scene],
                    })
               } catch (error) {
                    if (disposed) return
                    console.error('Failed to initialize the race game.', error)
                    setLoadError(true)
                    onReady(false)
               }
          }
          void initializeGame()

          return () => {
               disposed = true
               window.removeEventListener('resize', refreshLayout)
               sceneRef.current = null
               game?.destroy(true)
               host.replaceChildren()
               if (game) onReady(false)
          }
     }, [onReady])

     useEffect(() => {
          sceneRef.current?.setRacers(racers)
     }, [racers])

     useEffect(() => {
          sceneRef.current?.setDisplayOptions(showNames, showNumbers)
     }, [showNames, showNumbers])

     return (
          <div ref={hostRef} className="phaser-host" aria-label="Đường đua bệnh viện">
               {loadError && <p className="game-load-error" role="alert">Không tải được đường đua. Hãy tải lại trang để thử lại.</p>}
          </div>
     )
})

export default RaceCanvas