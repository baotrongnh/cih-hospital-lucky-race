import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import Phaser from 'phaser'
import type { CharacterAnimationState, Racer } from '../types'
import type { RaceCallbacks, StartRaceOptions } from './RaceScene'
import { RaceScene } from './RaceScene'

export interface RaceCanvasHandle {
     startRace: (options: StartRaceOptions) => void
     togglePause: () => void
     resetRace: () => void
     setRacers: (racers: Racer[]) => void
     setSpeed: (speed: number) => void
     previewAnimation: (state: CharacterAnimationState) => void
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
          previewAnimation: (state) => sceneRef.current?.previewAnimation(state),
     }), [])

     useEffect(() => {
          const host = hostRef.current
          if (!host) return
          let disposed = false
          let game: Phaser.Game | null = null
          const initializationTimer = window.setTimeout(() => {
               if (disposed) return
               const scene = new RaceScene((readyScene) => {
                    if (disposed) return
                    sceneRef.current = readyScene
                    sceneRef.current.setCallbacks({
                         onPhaseChange: (phase) => callbacksRef.current.onPhaseChange(phase),
                         onCountdown: (label) => callbacksRef.current.onCountdown(label),
                         onStandings: (standings) => callbacksRef.current.onStandings(standings),
                         onWinner: (results, seed) => callbacksRef.current.onWinner(results, seed),
                         onSeed: (seed) => callbacksRef.current.onSeed(seed),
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
                    width: 1200,
                    height: 560,
                    parent: host,
                    backgroundColor: '#eaf8ff',
                    transparent: false,
                    render: { antialias: true, roundPixels: false },
                    scale: { mode: Phaser.Scale.NONE, width: 1200, height: 560 },
                    scene: [scene],
               })
          })

          return () => {
               disposed = true
               window.clearTimeout(initializationTimer)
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

     return <div ref={hostRef} className="phaser-host" aria-label="Hospital race track" />
})

export default RaceCanvas