import { useEffect, useRef, useState } from 'react'
import {
     ArrowDown,
     ArrowUp,
     Check,
     ChevronDown,
     ClipboardPaste,
     Copy,
     Flag,
     Maximize,
     Pause,
     Play,
     Plus,
     RotateCcw,
     Settings2,
     Shuffle,
     Sparkles,
     Timer,
     Trash2,
     Trophy,
     UsersRound,
     X,
} from 'lucide-react'
import { CHARACTERS, getCharacter } from './data/characters'
import WaitingScreen from './components/WaitingScreen'
import WinnerFireworks from './components/WinnerFireworks'
import RaceCanvas, { type RaceCanvasHandle } from './game/RaceCanvas'
import { COUNTDOWN_AUDIO_START_OFFSET } from './game/countdownTiming'
import type { RaceCallbacks } from './game/RaceScene'
import type { RacePhase, RaceResult, Racer, RaceSettings } from './types'

const makeId = () =>
     typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`

const getBalancedCharacterIds = (count: number, existing: Racer[] = []) => {
     const usage = CHARACTERS.map((character) => ({
          id: character.id,
          count: existing.filter((racer) => racer.characterId === character.id).length,
     }))
     const ids: string[] = []

     for (let index = 0; index < count; index += 1) {
          const minimum = Math.min(...usage.map((character) => character.count))
          const candidates = usage.filter((character) => character.count === minimum)
          const selected = candidates[Math.floor(Math.random() * candidates.length)]
          ids.push(selected.id)
          selected.count += 1
     }

     return ids
}

const createRacers = (names: string[], existing: Racer[] = []): Racer[] => {
     const characterIds = getBalancedCharacterIds(names.length, existing)
     return names.map((name, index) => ({
          id: makeId(),
          name,
          characterId: characterIds[index],
     }))
}

const formatNumber = (number: number) => String(number).padStart(2, '0')
const defaultRacerName = (number: number) => `Tay đua ${number}`
const initialRacers = createRacers(
     Array.from(
          { length: CHARACTERS.length },
          (_, index) => defaultRacerName(index + 1),
     ),
)
const MAX_RACERS = 400
const DEV_WINNER_STORAGE_KEY = 'lucky-race-dev-winner-number'

const readStoredDevWinnerNumber = (): number | null => {
     try {
          const raw = window.localStorage.getItem(DEV_WINNER_STORAGE_KEY)
          if (!raw) return null
          const parsed = Number.parseInt(raw, 10)
          if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_RACERS) return null
          return parsed
     } catch {
          return null
     }
}

const writeStoredDevWinnerNumber = (value: number | null) => {
     try {
          if (value === null) window.localStorage.removeItem(DEV_WINNER_STORAGE_KEY)
          else window.localStorage.setItem(DEV_WINNER_STORAGE_KEY, String(value))
     } catch {
          // Ignore storage quota / privacy mode errors
     }
}

function WinnerCharacter({ racer }: { racer: Racer }) {
     const character = getCharacter(racer.characterId)
     const animation = character.animations.win
     const [frame, setFrame] = useState(0)

     useEffect(() => {
          setFrame(0)
          const interval = window.setInterval(
               () => setFrame((currentFrame) => (currentFrame + 1) % animation.frames.length),
               1000 / animation.frameRate,
          )
          return () => window.clearInterval(interval)
     }, [animation])

     return <img className="winner-character" src={animation.frames[frame]} alt="" />
}

function App() {
     const gameRef = useRef<RaceCanvasHandle>(null)
     const waitingMusicRef = useRef<HTMLAudioElement>(null)
     const countdownSoundRef = useRef<HTMLAudioElement>(null)
     const musicRef = useRef<HTMLAudioElement>(null)
     const victorySoundRef = useRef<HTMLAudioElement>(null)
     const [racers, setRacers] = useState<Racer[]>(initialRacers)
     const [phase, setPhase] = useState<RacePhase>('setup')
     const [countdown, setCountdown] = useState('')
     const [results, setResults] = useState<RaceResult[]>([])
     const [seed, setSeed] = useState('')
     const [raceSeed, setRaceSeed] = useState('')
     const [ready, setReady] = useState(false)
     const [soundOn, setSoundOn] = useState(true)
     const [settingsOpen, setSettingsOpen] = useState(false)
     const [crewOpen, setCrewOpen] = useState(false)
     const [racerSearch, setRacerSearch] = useState('')
     const [namesToImport, setNamesToImport] = useState('')
     const [customCount, setCustomCount] = useState(String(initialRacers.length))
     const [copied, setCopied] = useState(false)
     const [showWaiting, setShowWaiting] = useState(true)
     const [devModalOpen, setDevModalOpen] = useState(false)
     const [devWinnerNumber, setDevWinnerNumber] = useState<number | null>(() => readStoredDevWinnerNumber())
     const [devNumberInput, setDevNumberInput] = useState('')
     const [devError, setDevError] = useState('')
     const devInputRef = useRef<HTMLInputElement>(null)
     const [settings, setSettings] = useState<RaceSettings>({
          mode: 'distance',
          durationSeconds: 45,
          speed: 1,
          showNames: false,
          showNumbers: true,
          confetti: true,
          volume: 0.55,
     })

     const stopAudio = (element: HTMLAudioElement | null, reset = true) => {
          if (!element) return
          element.pause()
          if (reset) element.currentTime = 0
     }

     const playAudioElement = (element: HTMLAudioElement | null, reset = false, startAt?: number) => {
          if (!element || !soundOn || settings.volume <= 0) return false
          if (startAt !== undefined) element.currentTime = startAt
          else if (reset) element.currentTime = 0
          element.volume = settings.volume
          element.muted = false
          const playPromise = element.play()
          if (playPromise) {
               void playPromise.catch((error: unknown) => {
                    if (error instanceof DOMException && error.name === 'NotAllowedError') return
                    console.error('Unable to play audio:', error)
               })
          }
          return true
     }

     const playWaitingMusic = () => playAudioElement(waitingMusicRef.current)
     const playMusic = () => playAudioElement(musicRef.current)
     const stopVictorySound = () => stopAudio(victorySoundRef.current, true)
     const stopCountdownSound = () => stopAudio(countdownSoundRef.current, true)

     const playCountdownSound = () => {
          const countdownSound = countdownSoundRef.current
          if (!countdownSound) return
          countdownSound.volume = settings.volume
          countdownSound.muted = !soundOn || settings.volume <= 0
          try {
               countdownSound.currentTime = COUNTDOWN_AUDIO_START_OFFSET
          } catch {
               // Ignore seek errors before metadata is loaded
          }
          const playPromise = countdownSound.play()
          if (playPromise) {
               void playPromise.catch((error: unknown) => {
                    if (error instanceof DOMException && error.name === 'NotAllowedError') return
                    console.error('Unable to play countdown audio:', error)
               })
          }
     }

     const toggleSound = () => {
          setSoundOn((on) => {
               const nextOn = !on
               const muted = !nextOn || settings.volume <= 0
               if (waitingMusicRef.current) waitingMusicRef.current.muted = muted
               if (countdownSoundRef.current) countdownSoundRef.current.muted = muted
               if (musicRef.current) musicRef.current.muted = muted
               if (victorySoundRef.current) victorySoundRef.current.muted = muted

               if (nextOn && settings.volume > 0) {
                    if (phase === 'setup') {
                         const waitingMusic = waitingMusicRef.current
                         if (waitingMusic) {
                              waitingMusic.volume = settings.volume
                              void waitingMusic.play().catch(() => {})
                         }
                    } else if (phase === 'racing') {
                         const raceMusic = musicRef.current
                         if (raceMusic) {
                              raceMusic.volume = settings.volume
                              void raceMusic.play().catch(() => {})
                         }
                    }
               }
               return nextOn
          })
     }

     const playVictorySound = () => playAudioElement(victorySoundRef.current, true)

     useEffect(() => {
          const waitingMusic = waitingMusicRef.current
          const countdownSound = countdownSoundRef.current
          const raceMusic = musicRef.current
          const victorySound = victorySoundRef.current
          const isMuted = !soundOn || settings.volume <= 0

          if (victorySound) {
               victorySound.volume = settings.volume
               victorySound.muted = isMuted
          }
          if (countdownSound) {
               countdownSound.volume = settings.volume
               countdownSound.muted = isMuted
          }
          if (waitingMusic) {
               waitingMusic.volume = settings.volume
               waitingMusic.muted = isMuted
          }
          if (raceMusic) {
               raceMusic.volume = settings.volume
               raceMusic.muted = isMuted
          }

          if (phase === 'setup') {
               stopAudio(raceMusic, true)
               stopCountdownSound()
               stopVictorySound()
          } else if (phase === 'countdown') {
               stopAudio(waitingMusic, true)
               stopAudio(raceMusic, true)
               stopVictorySound()
          } else if (phase === 'racing') {
               stopAudio(waitingMusic, true)
               stopVictorySound()
          } else if (phase === 'paused') {
               stopAudio(waitingMusic, false)
               stopAudio(raceMusic, false)
          } else if (phase === 'finished') {
               stopAudio(waitingMusic, true)
               stopAudio(raceMusic, true)
               stopCountdownSound()
          }

          const activeMusic = phase === 'setup'
               ? waitingMusic
               : phase === 'racing'
                    ? raceMusic
                    : null

          if (!activeMusic || isMuted) {
               return
          }

          let disposed = false
          const removeUnlockListeners = () => {
               window.removeEventListener('pointerdown', handleFirstInteraction)
               window.removeEventListener('keydown', handleFirstInteraction)
               window.removeEventListener('touchstart', handleFirstInteraction)
          }
          const tryStartActiveMusic = () => {
               if (disposed) return
               activeMusic.volume = settings.volume
               activeMusic.muted = false
               if (!activeMusic.paused) {
                    removeUnlockListeners()
                    return
               }
               void activeMusic.play()
                    .then(() => {
                         removeUnlockListeners()
                    })
                    .catch((error: unknown) => {
                         if (error instanceof DOMException && error.name === 'NotAllowedError') return
                         console.error('Unable to play music:', error)
                    })
          }
          const handleFirstInteraction = () => {
               tryStartActiveMusic()
          }

          if (activeMusic.paused) {
               window.addEventListener('pointerdown', handleFirstInteraction, { passive: true })
               window.addEventListener('keydown', handleFirstInteraction, { passive: true })
               window.addEventListener('touchstart', handleFirstInteraction, { passive: true })
               tryStartActiveMusic()
          }

          return () => {
               disposed = true
               removeUnlockListeners()
          }
     }, [phase, settings.volume, soundOn, showWaiting])

     useEffect(() => {
          const handleKeyDown = (event: KeyboardEvent) => {
               if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
               const target = event.target as HTMLElement | null
               const isTypingTarget = target instanceof HTMLElement && (
                    target.tagName === 'INPUT'
                    || target.tagName === 'TEXTAREA'
                    || target.tagName === 'SELECT'
                    || target.isContentEditable
               )

               if (event.key === 'Escape' && devModalOpen) {
                    event.preventDefault()
                    setDevModalOpen(false)
                    return
               }

               if (isTypingTarget) return

               if (event.key.toLowerCase() === 't') {
                    event.preventDefault()
                    setDevModalOpen((open) => {
                         const nextOpen = !open
                         if (nextOpen) {
                              setDevNumberInput(devWinnerNumber !== null ? String(devWinnerNumber) : '')
                              setDevError('')
                         }
                         return nextOpen
                    })
               }
          }

          window.addEventListener('keydown', handleKeyDown)
          return () => window.removeEventListener('keydown', handleKeyDown)
     }, [devModalOpen, devWinnerNumber])

     useEffect(() => {
          if (!devModalOpen) return
          const timer = window.setTimeout(() => {
               devInputRef.current?.focus()
               devInputRef.current?.select()
          }, 20)
          return () => window.clearTimeout(timer)
     }, [devModalOpen])

     const callbacks: RaceCallbacks = {
          onPhaseChange: (nextPhase) => {
               setPhase(nextPhase)
               if (nextPhase === 'racing') playMusic()
          },
          onCountdown: (label) => {
               setCountdown(label)
          },
          onWinner: (nextResults, nextSeed) => {
               setResults(nextResults)
               setRaceSeed(nextSeed)
               setCountdown('')
               stopAudio(musicRef.current, true)
               stopCountdownSound()
               playVictorySound()
          },
          onSeed: setRaceSeed,
          getCountdownAudioTime: () => {
               const el = countdownSoundRef.current
               if (!el || el.paused || el.ended || el.readyState < 2) return null
               return Math.max(0, el.currentTime - COUNTDOWN_AUDIO_START_OFFSET)
          },
     }

     const updateSettings = <Key extends keyof RaceSettings>(key: Key, value: RaceSettings[Key]) => {
          setSettings((current) => ({ ...current, [key]: value }))
          if (key === 'speed') gameRef.current?.setSpeed(value as number)
     }

     const fillRacers = (count: number) => {
          const parsedCount = Number.isFinite(count) ? Math.floor(count) : 2
          const boundedCount = Math.max(2, Math.min(MAX_RACERS, parsedCount))
          setCustomCount(String(boundedCount))
          setRacers(createRacers(Array.from({ length: boundedCount }, (_, index) => defaultRacerName(index + 1))))
          setResults([])
          setPhase('setup')
          gameRef.current?.resetRace()
     }

     const addRacer = () => {
          if (racers.length >= MAX_RACERS) return
          setRacers((current) => [
               ...current,
               ...createRacers([defaultRacerName(current.length + 1)], current),
          ])
     }

     const updateRacer = (id: string, patch: Partial<Racer>) => {
          setRacers((current) => current.map((racer) => racer.id === id ? { ...racer, ...patch } : racer))
     }

     const moveRacer = (index: number, direction: -1 | 1) => {
          setRacers((current) => {
               const target = index + direction
               if (target < 0 || target >= current.length) return current
               const reordered = [...current]
                    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
               return reordered
          })
     }

     const applyNames = () => {
          const names = namesToImport.split(/\r?\n/).map((name) => name.trim()).filter(Boolean).slice(0, MAX_RACERS)
          if (names.length === 0) return
          setRacers((current) => {
               const added = createRacers(names.slice(current.length), current)
               return names.map((name, index) => ({
                    ...(current[index] ?? added[index - current.length]),
                    name: name.slice(0, 28),
               }))
          })
          setNamesToImport('')
     }

     const startRace = (racersForRace = racers) => {
          if (!ready || racersForRace.length < 2) return
          stopVictorySound()
          stopAudio(waitingMusicRef.current, true)
          stopAudio(musicRef.current, true)
          playCountdownSound()
          const raceRacers = racersForRace.map((racer, index) => ({
               ...racer,
               name: racer.name.trim() || defaultRacerName(index + 1),
          }))
          setRacers(raceRacers)
          setResults([])
          setCountdown('')
          const nextSeed = seed.trim()
          const targetWinnerId = devWinnerNumber !== null
               && devWinnerNumber >= 1
               && devWinnerNumber <= raceRacers.length
               ? raceRacers[devWinnerNumber - 1]?.id
               : undefined
          gameRef.current?.startRace({
               racers: raceRacers,
               mode: settings.mode,
               durationSeconds: settings.durationSeconds,
               speed: settings.speed,
               seed: nextSeed,
               targetWinnerId,
               showNames: settings.showNames,
               showNumbers: settings.showNumbers,
               confetti: settings.confetti,
          })
     }

     const newRace = () => {
          stopVictorySound()
          stopCountdownSound()
          stopAudio(musicRef.current, true)
          gameRef.current?.resetRace()
          setResults([])
          setCountdown('')
          setRaceSeed('')
          setSeed('')
          setPhase('setup')
          playWaitingMusic()
     }

     const copyResults = async () => {
          const text = results.map((result) => `${result.place}. ${result.name}`).join('\n')
          try {
               await navigator.clipboard.writeText(text)
               setCopied(true)
               window.setTimeout(() => setCopied(false), 1600)
          } catch {
               setCopied(false)
          }
     }

     const toggleFullscreen = () => {
          if (document.fullscreenElement) void document.exitFullscreen()
          else void document.documentElement.requestFullscreen()
     }

     const randomAssign = () => {
          setRacers((current) => {
               const characterIds = getBalancedCharacterIds(current.length)
               return current.map((racer, index) => ({ ...racer, characterId: characterIds[index] }))
          })
     }

     const pauseOrResume = () => gameRef.current?.togglePause()

     const saveDevWinnerNumber = (event: React.FormEvent) => {
          event.preventDefault()
          const trimmed = devNumberInput.trim()
          if (!/^\d+$/.test(trimmed)) {
               setDevError(`1 – ${MAX_RACERS}`)
               return
          }
          const parsed = Number.parseInt(trimmed, 10)
          if (parsed < 1 || parsed > MAX_RACERS) {
               setDevError(`1 – ${MAX_RACERS}`)
               return
          }
          setDevWinnerNumber(parsed)
          writeStoredDevWinnerNumber(parsed)
          setDevNumberInput(String(parsed))
          setDevError('')
     }

     const clearDevWinnerNumber = () => {
          setDevWinnerNumber(null)
          writeStoredDevWinnerNumber(null)
          setDevNumberInput('')
          setDevError('')
     }

     const isLocked = phase === 'countdown' || phase === 'racing' || phase === 'paused'
     const winner = results[0]
     const winnerNumber = winner
          ? String(racers.findIndex((racer) => racer.id === winner.id) + 1).padStart(3, '0')
          : ''
     const searchTerm = racerSearch.trim().toLocaleLowerCase()
     const visibleRacers = racers
          .map((racer, index) => ({ racer, index }))
          .filter(({ racer, index }) => !searchTerm
               || `${racer.name} ${getCharacter(racer.characterId).name} ${defaultRacerName(index + 1)}`
                    .toLocaleLowerCase()
                    .includes(searchTerm))

     return (
          <div className={`app-shell ${crewOpen ? 'crew-open' : ''}`}>
               <audio
                    ref={waitingMusicRef}
                    src="/assets/audio/waiting%20screen%20music.mp3"
                    loop
                    preload="auto"
               />
               <audio
                    ref={countdownSoundRef}
                    src="/assets/audio/Countdown%203,%202,%201...%20GO!%20(Deep%20Voice)%20-%20Sound%20Effect.mp3"
                    preload="auto"
               />
               <audio
                    ref={musicRef}
                    src="/assets/audio/Subway%20Surfers%20Theme%20%28Deep%20House%20Remix%29%20-%20Memnicus.mp3"
                    loop
                    preload="auto"
               />
               <audio
                    ref={victorySoundRef}
                    src="/assets/audio/Victory%20Sound%20Effect%20-%20Der%20Test.mp3"
                    preload="auto"
               />
               <header className="topbar">
                    <a
                         className="brand"
                         href="#home"
                         aria-label="Trang chủ Đường đua may mắn"
                         onClick={(event) => {
                              event.preventDefault()
                              if (!isLocked) setShowWaiting(true)
                         }}
                    >
                         <img className="brand-logo" src="/assets/logo.png" alt="" />
                         <span className="brand-copy"><strong>Đường đua may mắn</strong><small>BỆNH VIỆN QUỐC TẾ CITY</small></span>
                    </a>
                    <div className="topbar-actions">
                         {phase === 'racing' || phase === 'paused' ? (
                              <button
                                   className="icon-button topbar-race-play"
                                   type="button"
                                   title={phase === 'paused' ? 'Tiếp tục' : 'Tạm dừng'}
                                   aria-label={phase === 'paused' ? 'Tiếp tục' : 'Tạm dừng'}
                                   onClick={pauseOrResume}
                              >
                                   {phase === 'paused' ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
                              </button>
                         ) : (
                              <button
                                   className="icon-button topbar-race-play"
                                   type="button"
                                   title={phase === 'finished' ? 'Đua lại' : 'Bắt đầu đua'}
                                   aria-label={phase === 'finished' ? 'Đua lại' : 'Bắt đầu đua'}
                                   disabled={!ready || racers.length < 2 || isLocked}
                                   onClick={() => startRace()}
                              >
                                   <Play size={18} fill="currentColor" />
                              </button>
                         )}
                         <button
                              className="icon-button topbar-race-reset"
                              type="button"
                              title="Bắt đầu lại"
                              aria-label="Bắt đầu lại"
                              disabled={!ready || phase === 'countdown'}
                              onClick={() => startRace()}
                         >
                              <RotateCcw size={17} />
                         </button>
                         <span className="topbar-divider" aria-hidden="true" />
                         <button className="icon-button" type="button" title="Quản lý tay đua" aria-label="Mở danh sách tay đua" onClick={() => setCrewOpen(true)}>
                              <UsersRound size={19} />
                         </button>
                         <button className="icon-button" type="button" title="Settings" aria-label="Open settings" onClick={() => setSettingsOpen(true)}>
                              <Settings2 size={19} />
                         </button>
                         <button className="icon-button" type="button" title="Toàn màn hình" aria-label="Bật hoặc tắt toàn màn hình" onClick={toggleFullscreen}>
                              <Maximize size={18} />
                         </button>
                    </div>
               </header>

               <main className="page-content" id="home">
                    <section className="page-heading">
                         <div>
                              <p className="eyebrow"><span className="eyebrow-line" /> ĐƯỜNG ĐUA MAY MẮN · NIỀM VUI BẤT TẬN</p>
                              <h1>Sẵn sàng, <span>xuất phát!</span></h1>
                              <p className="heading-subtitle">Chọn đội đua, cùng cổ vũ và chờ xem ai sẽ về đích đầu tiên.</p>
                         </div>
                         <div className="heading-stamp" aria-hidden="true">
                              <div className="stamp-cross">+</div>
                              <div><strong>100%</strong><span>MAY MẮN</span></div>
                         </div>
                    </section>

                    <section className="game-layout" aria-label="Thiết lập và đường đua">
                         <div className="arena-column">
                              <section className="arena-panel">
                                   <div className="arena-heading">
                                        <div>
                                             <div className="section-label"><span className="mini-spark"><Sparkles size={13} /></span> ĐƯỜNG ĐUA TRỰC TIẾP</div>
                                             <h2>Đường đua <span className="racer-total">{racers.length} tay đua</span></h2>
                                        </div>
                                        <div className={`race-status status-${phase}`}>
                                             <span className="status-dot" />
                                             {phase === 'setup' ? 'SẴN SÀNG' : phase === 'countdown' ? 'CHUẨN BỊ' : phase === 'racing' ? 'ĐANG ĐUA' : phase === 'paused' ? 'TẠM DỪNG' : 'ĐÃ VỀ ĐÍCH'}
                                        </div>
                                   </div>

                                   <div className="track-frame">
                                        <div className="track-scroll">
                                             <RaceCanvas
                                                  ref={gameRef}
                                                  onReady={setReady}
                                                  callbacks={callbacks}
                                                  racers={racers}
                                                  showNames={settings.showNames}
                                                  showNumbers={settings.showNumbers}
                                             />
                                             {countdown && (phase === 'countdown' || countdown === 'GO!') && (
                                                  <div key={countdown} className={`countdown-overlay ${countdown === 'GO!' ? 'is-go' : ''}`} aria-live="assertive">
                                                       <span>{countdown === 'GO!' ? 'XUẤT PHÁT!' : countdown}</span>
                                                  </div>
                                             )}
                                             {winner && phase === 'finished' && (
                                                  <div className="winner-overlay">
                                                       <WinnerFireworks active={settings.confetti} />
                                                       <div className="winner-confetti confetti-one" aria-hidden="true" />
                                                       <div className="winner-confetti confetti-two" aria-hidden="true" />
                                                       <article className="winner-card" aria-live="assertive">
                                                            <div className="winner-brand">
                                                                 <img src="/assets/logo.png" alt="" />
                                                                 <div><span>ĐƯỜNG ĐUA MAY MẮN</span><strong>CHUNG MỘT HÀNH TRÌNH · VỮNG BƯỚC TƯƠNG LAI</strong></div>
                                                            </div>
                                                            <div className="winner-stage">
                                                                 <span className="winner-laurel winner-laurel-left" aria-hidden="true">❧</span>
                                                                 <div className="winner-medal">
                                                                      <span className="winner-orbit" />
                                                                      <WinnerCharacter racer={winner} />
                                                                 </div>
                                                                 <span className="winner-laurel winner-laurel-right" aria-hidden="true">❧</span>
                                                                 <Sparkles className="winner-sparkle winner-sparkle-left" size={29} aria-hidden="true" />
                                                                 <Sparkles className="winner-sparkle winner-sparkle-right" size={25} aria-hidden="true" />
                                                            </div>
                                                            <div className="winner-ribbon">
                                                                 <p className="winner-kicker">CÙNG CHÚC MỪNG</p>
                                                                 <h3>NGƯỜI CHIẾN THẮNG!</h3>
                                                            </div>
                                                            <div className="winner-nameplate">
                                                                 <span>MÃ SỐ NGƯỜI CHIẾN THẮNG</span>
                                                                 <strong>{winnerNumber}</strong>
                                                                 <p className="winner-name">{winner.name}</p>
                                                            </div>
                                                            <div className="winner-actions">
                                                                 <button className="button button-primary button-small" type="button" onClick={() => startRace()}><RotateCcw size={15} /> Chơi lại</button>
                                                                 <button className="button button-light button-small" type="button" onClick={newRace}>Cuộc đua mới</button>
                                                            </div>
                                                            <button className="winner-remove" type="button" disabled={racers.length <= 2} onClick={() => startRace(racers.filter((racer) => racer.id !== winner.id))}>
                                                                 <Trash2 size={13} /> Đua lại không có {winner.name}
                                                            </button>
                                                       </article>
                                                  </div>
                                             )}
                                        </div>
                                   </div>
                              </section>

                              <section className="results-strip" aria-label="Kết quả cuộc đua">
                                   <div className="results-title"><Trophy size={18} /><div><strong>{winner ? 'THỨ HẠNG VỀ ĐÍCH' : 'CÙNG TRANH TÀI THẬT VUI'}</strong><span>{winner ? `Mã lượt đua: ${raceSeed}` : 'Mỗi tay đua đều có cơ hội chiến thắng.'}</span></div></div>
                                   {winner ? (
                                        <>
                                             <div className="podium-list">
                                                  {results.slice(0, 3).map((result) => <span className={`podium-place place-${result.place}`} key={result.id}><b>{formatNumber(result.place)}</b>{result.name}</span>)}
                                             </div>
                                             <button className="copy-button" type="button" onClick={() => void copyResults()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Đã sao chép' : 'Sao chép kết quả'}</button>
                                        </>
                                   ) : (
                                        <div className="results-note"><span className="note-cross">+</span><span>Một xe cứu thương, ngập tràn nhiệt huyết.</span></div>
                                   )}
                              </section>
                         </div>

                         <aside className="setup-panel" role="dialog" aria-modal="true" aria-labelledby="crew-title">
                              <div className="setup-heading">
                                   <div>
                                        <div className="section-label"><span className="section-number">01</span> QUẢN LÝ ĐỘI ĐUA</div>
                                        <h2 id="crew-title">Danh sách tay đua <span className="crew-count">{racers.length}/{MAX_RACERS}</span></h2>
                                        <p className="crew-description">Đặt tên, chọn nhân vật và sắp xếp thứ tự xuất phát.</p>
                                   </div>
                                   <div className="setup-heading-actions">
                                        <button className="add-button" type="button" title="Thêm tay đua" aria-label="Thêm tay đua" disabled={racers.length >= MAX_RACERS || isLocked} onClick={addRacer}><Plus size={19} /></button>
                                        <button className="icon-button crew-close" type="button" title="Đóng danh sách tay đua" aria-label="Đóng danh sách tay đua" onClick={() => setCrewOpen(false)}><X size={18} /><span>Đóng</span></button>
                                   </div>
                              </div>
                              <div className="quick-fill" aria-label="Đặt số lượng tay đua">
                                   <span>ĐẶT SỐ LƯỢNG</span>
                                   {[5, 10, 20, 50, 100, 200, MAX_RACERS].map((count) => <button type="button" key={count} className={racers.length === count ? 'quick-active' : ''} disabled={isLocked} onClick={() => fillRacers(count)}>{count}</button>)}
                              </div>
                              <div className="custom-fill">
                                   <label htmlFor="custom-racer-count">SỐ TAY ĐUA</label>
                                   <input id="custom-racer-count" type="number" min="2" max={MAX_RACERS} value={customCount} disabled={isLocked} onChange={(event) => setCustomCount(event.target.value)} />
                                   <button type="button" disabled={isLocked} onClick={() => fillRacers(Number(customCount))}>Áp dụng</button>
                              </div>
                              <div className="roster-search">
                                   <label htmlFor="racer-search">TÌM TAY ĐUA</label>
                                   <input id="racer-search" type="search" value={racerSearch} onChange={(event) => setRacerSearch(event.target.value)} placeholder="Tìm theo tên hoặc nhân vật..." />
                                   <span>{visibleRacers.length} / {racers.length}</span>
                              </div>

                              <div className="roster" aria-label="Danh sách tay đua">
                                   {visibleRacers.length ? visibleRacers.map(({ racer, index }) => (
                                        <div className="racer-row" key={racer.id}>
                                             <span className="racer-index">{formatNumber(index + 1)}</span>
                                             <div className="racer-fields">
                                                  <input
                                                       className="racer-name"
                                                       aria-label={`Tên tay đua ${index + 1}`}
                                                       value={racer.name}
                                                       maxLength={28}
                                                       disabled={isLocked}
                                                       onChange={(event) => updateRacer(racer.id, { name: event.target.value })}
                                                       onBlur={() => {
                                                            if (!racer.name.trim()) updateRacer(racer.id, { name: defaultRacerName(index + 1) })
                                                       }}
                                                  />
                                                  <label className="character-select">
                                                       <span className="character-dot" />
                                                       <select aria-label={`Nhân vật tay đua ${index + 1}`} value={racer.characterId} disabled={isLocked} onChange={(event) => updateRacer(racer.id, { characterId: event.target.value })}>
                                                            {CHARACTERS.map((character) => <option value={character.id} key={character.id}>{character.name}</option>)}
                                                       </select>
                                                       <ChevronDown size={12} />
                                                  </label>
                                             </div>
                                             <div className="row-actions">
                                                  <button type="button" title="Chuyển lên" aria-label={`Chuyển ${racer.name} lên`} disabled={isLocked || index === 0} onClick={() => moveRacer(index, -1)}><ArrowUp size={16} /></button>
                                                  <button type="button" title="Chuyển xuống" aria-label={`Chuyển ${racer.name} xuống`} disabled={isLocked || index === racers.length - 1} onClick={() => moveRacer(index, 1)}><ArrowDown size={16} /></button>
                                                  <button type="button" className="remove-racer" title="Xóa tay đua" aria-label={`Xóa ${racer.name}`} disabled={isLocked || racers.length <= 2} onClick={() => setRacers((current) => current.filter((entry) => entry.id !== racer.id))}><Trash2 size={16} /></button>
                                             </div>
                                        </div>
                                   )) : <p className="roster-empty">Không tìm thấy tay đua phù hợp.</p>}
                              </div>

                              <div className="roster-tools">
                                   <button className="text-action" type="button" title={CHARACTERS.length < 2 ? 'Cần thêm nhân vật để có thể chọn ngẫu nhiên.' : 'Chọn ngẫu nhiên nhân vật'} disabled={isLocked || CHARACTERS.length < 2} onClick={randomAssign}><Shuffle size={14} /> Chọn nhân vật ngẫu nhiên</button>
                                   <details className="paste-names">
                                        <summary><ClipboardPaste size={14} /> Dán danh sách tên <ChevronDown size={12} /></summary>
                                        <div className="paste-content">
                                             <textarea value={namesToImport} onChange={(event) => setNamesToImport(event.target.value)} placeholder={'Mỗi dòng một tên\nAn\nBình\nChi'} disabled={isLocked} />
                                             <button className="button button-primary button-import" type="button" disabled={isLocked || !namesToImport.trim()} onClick={applyNames}>Áp dụng tên</button>
                                        </div>
                                   </details>
                              </div>

                              <div className="settings-divider" />
                              <div className="race-config-heading"><span className="section-number">02</span><span>RACE SETTINGS</span></div>
                              <div className="mode-switch" role="group" aria-label="Race mode">
                                   <button type="button" className={settings.mode === 'distance' ? 'selected' : ''} onClick={() => updateSettings('mode', 'distance')}><Flag size={14} /> Distance</button>
                                   <button type="button" className={settings.mode === 'timer' ? 'selected' : ''} onClick={() => updateSettings('mode', 'timer')}><Timer size={14} /> Timer</button>
                              </div>
                              <label className="duration-setting">
                                   <span>{settings.mode === 'timer' ? 'Timer duration' : 'Race distance'} <strong>{settings.durationSeconds}s</strong></span>
                                   <input type="range" min="20" max="60" step="1" value={settings.durationSeconds} onChange={(event) => updateSettings('durationSeconds', Number(event.target.value))} />
                                   <small>{settings.mode === 'timer' ? 'Leader at the buzzer wins.' : 'First across the line wins.'}</small>
                              </label>
                              <label className="seed-input">
                                   <span>RANDOM SEED <small>Optional, for a repeatable result</small></span>
                                   <input value={seed} onChange={(event) => setSeed(event.target.value)} placeholder="Leave blank for a surprise" maxLength={40} disabled={isLocked} />
                              </label>

                              <div className="setup-footer">
                                   <span><span className="ready-icon"><Check size={12} /></span> {CHARACTERS.length} nhân vật hiện có</span>
                                   <span>{racers.length}/{MAX_RACERS} tay đua</span>
                              </div>
                         </aside>
                    </section>

                    <footer className="page-footer"><span>HẾT MÌNH CỔ VŨ · MAY MẮN VỀ ĐÍCH</span><span>ĐƯỜNG ĐUA MAY MẮN <span className="footer-cross">+</span></span></footer>
               </main>

               {showWaiting && (
                    <WaitingScreen
                         soundOn={soundOn}
                         maxRacers={MAX_RACERS}
                         onToggleSound={toggleSound}
                         onOpenCrew={() => setCrewOpen(true)}
                         onOpenSettings={() => setSettingsOpen(true)}
                         onToggleFullscreen={toggleFullscreen}
                         onStart={() => {
                              playWaitingMusic()
                              setShowWaiting(false)
                         }}
                         results={results}
                    />
               )}

               {settingsOpen && (
                    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false) }}>
                         <section className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
                              <div className="modal-heading"><div><div className="section-label"><span className="section-number">03</span> PREFERENCES</div><h2 id="settings-title">Race settings</h2></div><button className="icon-button" type="button" onClick={() => setSettingsOpen(false)} aria-label="Close settings"><X size={19} /></button></div>
                              <div className="setting-toggle"><span><strong>Sound</strong><small>Mute or unmute background music and effects.</small></span><button type="button" role="switch" aria-label="Sound" aria-checked={soundOn} className={`toggle ${soundOn ? 'on' : ''}`} onClick={toggleSound}><span /></button></div>
                              <label className="modal-range"><span>Sound volume <strong>{Math.round(settings.volume * 100)}%</strong></span><input type="range" min="0" max="1" step="0.05" value={settings.volume} onChange={(event) => updateSettings('volume', Number(event.target.value))} /></label>
                              <label className="modal-range"><span>Race speed <strong>{settings.speed.toFixed(2)}×</strong></span><input type="range" min="0.65" max="1.7" step="0.05" value={settings.speed} onChange={(event) => updateSettings('speed', Number(event.target.value))} aria-label="Race speed" /></label>
                              <div className="setting-toggle"><span><strong>Winner confetti</strong><small>Celebrate the finish with a burst of color.</small></span><button type="button" role="switch" aria-label="Winner confetti" aria-checked={settings.confetti} className={`toggle ${settings.confetti ? 'on' : ''}`} onClick={() => updateSettings('confetti', !settings.confetti)}><span /></button></div>
                              <div className="setting-toggle"><span><strong>Racer names</strong><small>Show names above each character.</small></span><button type="button" role="switch" aria-label="Racer names" aria-checked={settings.showNames} className={`toggle ${settings.showNames ? 'on' : ''}`} onClick={() => updateSettings('showNames', !settings.showNames)}><span /></button></div>
                              <div className="setting-toggle"><span><strong>Racer numbers</strong><small>Show lane numbers on the track.</small></span><button type="button" role="switch" aria-label="Racer numbers" aria-checked={settings.showNumbers} className={`toggle ${settings.showNumbers ? 'on' : ''}`} onClick={() => updateSettings('showNumbers', !settings.showNumbers)}><span /></button></div>
                              <button className="button button-primary modal-done" type="button" onClick={() => setSettingsOpen(false)}>All set</button>
                         </section>
                    </div>
               )}

               {devModalOpen && (
                    <section className="dev-modal" role="dialog" aria-modal="false" aria-label="Dev number">
                         <div className="dev-current-row">
                              <strong className={`dev-current-tag ${devWinnerNumber === null ? 'is-empty' : ''}`}>
                                   {devWinnerNumber !== null ? `#${String(devWinnerNumber).padStart(3, '0')}` : '—'}
                              </strong>
                              <button
                                   className="dev-clear-btn"
                                   type="button"
                                   disabled={devWinnerNumber === null && !devNumberInput}
                                   onClick={clearDevWinnerNumber}
                              >
                                   Clear
                              </button>
                              <button className="dev-close-btn" type="button" onClick={() => setDevModalOpen(false)} aria-label="Close">
                                   <X size={15} />
                              </button>
                         </div>

                         <form className="dev-input-row" onSubmit={saveDevWinnerNumber}>
                              <input
                                   ref={devInputRef}
                                   id="dev-winner-input"
                                   type="number"
                                   min={1}
                                   max={MAX_RACERS}
                                   step={1}
                                   inputMode="numeric"
                                   value={devNumberInput}
                                   onChange={(event) => {
                                        setDevNumberInput(event.target.value)
                                        if (devError) setDevError('')
                                   }}
                                   placeholder={`1–${racers.length}`}
                                   aria-label="Winner number"
                              />
                              <button className="dev-save-btn" type="submit">OK</button>
                         </form>
                         {devError && <p className="dev-feedback is-error" role="alert">{devError}</p>}
                    </section>
               )}
          </div>
     )
}

export default App