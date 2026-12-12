import { useLayoutEffect, useRef, useState } from 'react'
import {
     ArrowDown,
     ArrowUp,
     Check,
     ChevronDown,
     ClipboardPaste,
     Copy,
     Flag,
     HeartPulse,
     Maximize,
     Pause,
     Play,
     Plus,
     RotateCcw,
     Settings2,
     Shuffle,
     Sparkles,
     Trash2,
     Trophy,
     X,
} from 'lucide-react'
import { CHARACTERS } from './data/characters'
import RaceCanvas, { type RaceCanvasHandle } from './game/RaceCanvas'
import type { RaceCallbacks } from './game/RaceScene'
import type { RacePhase, RaceResult, Racer, RaceSettings } from './types'

const makeId = () =>
     typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`

const createRacer = (name: string): Racer => ({ id: makeId(), name, characterId: CHARACTERS[0].id })

const initialRacers = ['Nurse Nova', 'Dr. Dash', 'Pip', 'Sunny', 'Milo', 'Ruby'].map(createRacer)

const formatNumber = (number: number) => String(number).padStart(2, '0')

function App() {
     const gameRef = useRef<RaceCanvasHandle>(null)
     const audioContextRef = useRef<AudioContext | null>(null)
     const leaderboardRef = useRef<HTMLDivElement>(null)
     const previousRowPositionsRef = useRef<Map<string, number>>(new Map())
     const [racers, setRacers] = useState<Racer[]>(initialRacers)
     const [phase, setPhase] = useState<RacePhase>('setup')
     const [countdown, setCountdown] = useState('')
     const [results, setResults] = useState<RaceResult[]>([])
     const [standings, setStandings] = useState<RaceResult[]>(() =>
          initialRacers.map((racer, index) => ({ ...racer, place: index + 1 })),
     )
     const [seed, setSeed] = useState('')
     const [raceSeed, setRaceSeed] = useState('')
     const [ready, setReady] = useState(false)
     const [soundOn, setSoundOn] = useState(true)
     const [settingsOpen, setSettingsOpen] = useState(false)
     const [namesToImport, setNamesToImport] = useState('')
     const [customCount, setCustomCount] = useState(String(initialRacers.length))
     const [copied, setCopied] = useState(false)
     const [settings, setSettings] = useState<RaceSettings>({
          durationSeconds: 12,
          speed: 1,
          showNames: false,
          showNumbers: true,
          confetti: true,
          volume: 0.55,
     })

     const playCue = (cue: 'countdown' | 'go' | 'winner') => {
          if (!soundOn || settings.volume <= 0) return
          const AudioContextClass = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          if (!AudioContextClass) return
          const context = audioContextRef.current ?? new AudioContextClass()
          audioContextRef.current = context
          if (context.state === 'suspended') void context.resume()
          const frequencies = cue === 'winner' ? [523.25, 659.25, 783.99] : cue === 'go' ? [659.25] : [440]
          frequencies.forEach((frequency, index) => {
               const oscillator = context.createOscillator()
               const gain = context.createGain()
               const startAt = context.currentTime + index * 0.11
               oscillator.type = cue === 'winner' ? 'triangle' : 'sine'
               oscillator.frequency.value = frequency
               gain.gain.setValueAtTime(settings.volume * 0.14, startAt)
               gain.gain.exponentialRampToValueAtTime(0.001, startAt + (cue === 'winner' ? 0.34 : 0.16))
               oscillator.connect(gain)
               gain.connect(context.destination)
               oscillator.start(startAt)
               oscillator.stop(startAt + 0.36)
          })
     }

     const callbacks: RaceCallbacks = {
          onPhaseChange: setPhase,
          onCountdown: (label) => {
               setCountdown(label)
               if (label === 'GO!') playCue('go')
               else if (label) playCue('countdown')
          },
          onStandings: setStandings,
          onWinner: (nextResults, nextSeed) => {
               setResults(nextResults)
               setStandings(nextResults)
               setRaceSeed(nextSeed)
               setCountdown('')
               playCue('winner')
          },
          onSeed: setRaceSeed,
     }

     const updateSettings = <Key extends keyof RaceSettings>(key: Key, value: RaceSettings[Key]) => {
          setSettings((current) => ({ ...current, [key]: value }))
          if (key === 'speed' && typeof value === 'number') gameRef.current?.setSpeed(value)
     }

     const fillRacers = (count: number) => {
          const parsedCount = Number.isFinite(count) ? Math.floor(count) : 2
          const boundedCount = Math.max(2, Math.min(30, parsedCount))
          setCustomCount(String(boundedCount))
          setRacers(Array.from({ length: boundedCount }, (_, index) => createRacer(`Player ${formatNumber(index + 1)}`)))
          setResults([])
          setPhase('setup')
          gameRef.current?.resetRace()
     }

     const addRacer = () => {
          if (racers.length >= 30) return
          setRacers((current) => [...current, createRacer(`Player ${formatNumber(current.length + 1)}`)])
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
          const names = namesToImport.split(/\r?\n/).map((name) => name.trim()).filter(Boolean).slice(0, 30)
          if (names.length === 0) return
          setRacers((current) => names.map((name, index) => ({
               ...(current[index] ?? createRacer(name)),
               name: name.slice(0, 28),
          })))
          setNamesToImport('')
     }

     const startRace = (replay = false, racersForRace = racers) => {
          if (!ready || racersForRace.length === 0) return
          const raceRacers = racersForRace.map((racer, index) => ({
               ...racer,
               name: racer.name.trim() || `Player ${formatNumber(index + 1)}`,
          }))
          setRacers(raceRacers)
          setResults([])
          setStandings(raceRacers.map((racer, index) => ({ ...racer, place: index + 1 })))
          setCountdown('3')
          const nextSeed = replay ? raceSeed : seed.trim()
          gameRef.current?.startRace({
               racers: raceRacers,
               durationSeconds: settings.durationSeconds,
               speed: settings.speed,
               seed: nextSeed,
               showNames: settings.showNames,
               showNumbers: settings.showNumbers,
               confetti: settings.confetti,
          })
     }

     const newRace = () => {
          gameRef.current?.resetRace()
          setResults([])
          setCountdown('')
          setRaceSeed('')
          setSeed('')
          setPhase('setup')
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
          setRacers((current) => current.map((racer) => ({
               ...racer,
               characterId: CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id,
          })))
     }

     const pauseOrResume = () => gameRef.current?.togglePause()

     const isLocked = phase === 'countdown' || phase === 'racing' || phase === 'paused'
     const winner = results[0]
     const modeName = 'FINISH LINE RACE'
     const liveStandings: RaceResult[] = phase === 'setup' || standings.length === 0
          ? racers.map((racer, index) => ({ ...racer, place: index + 1 }))
          : standings

     useLayoutEffect(() => {
          const list = leaderboardRef.current
          if (!list) return
          const rows = [...list.querySelectorAll<HTMLElement>('[data-racer-id]')]
          const nextPositions = new Map<string, number>()

          rows.forEach((row) => {
               const id = row.dataset.racerId
               if (!id) return
               const nextTop = row.offsetTop
               const previousTop = previousRowPositionsRef.current.get(id)
               nextPositions.set(id, nextTop)
               if (previousTop === undefined || previousTop === nextTop) return

               row.getAnimations().forEach((animation) => animation.cancel())
               if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
               row.animate(
                    [
                         { transform: `translateY(${previousTop - nextTop}px)` },
                         { transform: 'translateY(0)' },
                    ],
                    { duration: 360, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)' },
               )
          })

          previousRowPositionsRef.current = nextPositions
     }, [liveStandings])

     return (
          <div className={`app-shell ${settingsOpen ? 'settings-open' : ''}`}>
               <header className="topbar">
                    <a className="brand" href="#home" aria-label="Lucky Race home">
                         <span className="brand-mark"><HeartPulse size={22} strokeWidth={2.6} /></span>
                         <span className="brand-copy"><strong>lucky race</strong><small>EMERGENCY LEAGUE</small></span>
                    </a>
                    <div className="topbar-actions">
                         <span className="season-tag"><span className="pulse-dot" /> HOSPITAL RACE DAY</span>
                         <button className="icon-button" type="button" title="Settings" aria-label="Open settings" onClick={() => setSettingsOpen(true)}>
                              <Settings2 size={19} />
                         </button>
                         <button className="icon-button" type="button" title="Fullscreen" aria-label="Toggle fullscreen" onClick={toggleFullscreen}>
                              <Maximize size={18} />
                         </button>
                    </div>
               </header>

               <main className="page-content" id="home">
                    <section className="page-heading">
                         <div>
                              <p className="eyebrow"><span className="eyebrow-line" /> THE LITTLE RACE WITH BIG HEARTS</p>
                              <h1>Ready, set, <span>rescue!</span></h1>
                              <p className="heading-subtitle">Pick your crew. Cheer them on. Let luck choose the fastest.</p>
                         </div>
                         <div className="heading-stamp" aria-hidden="true">
                              <div className="stamp-cross">+</div>
                              <div><strong>100%</strong><span>GOOD LUCK</span></div>
                         </div>
                    </section>

                    <section className="game-layout" aria-label="Live race and leaderboard">
                         <div className="arena-column">
                              <section className="arena-panel">
                                   <div className="arena-heading">
                                        <div>
                                             <div className="section-label"><span className="mini-spark"><Sparkles size={13} /></span> LIVE TRACK</div>
                                             <h2>Race arena <span className="racer-total">{racers.length} racers</span></h2>
                                        </div>
                                        <div className={`race-status status-${phase}`}>
                                             <span className="status-dot" />
                                             {phase === 'setup' ? 'ON THE GRID' : phase === 'countdown' ? 'GET READY' : phase === 'racing' ? 'RACING' : phase === 'paused' ? 'PAUSED' : 'FINISHED'}
                                        </div>
                                   </div>

                                   <div className="track-frame">
                                        <div className="track-legend"><span><i className="legend-start" /> START</span><span className="track-mode"><Flag size={12} /> {modeName}</span></div>
                                        <div className="track-scroll">
                                             <RaceCanvas
                                                  ref={gameRef}
                                                  onReady={setReady}
                                                  callbacks={callbacks}
                                                  racers={racers}
                                                  showNames={settings.showNames}
                                                  showNumbers={settings.showNumbers}
                                             />
                                             {countdown && phase === 'countdown' && (
                                                  <div className={`countdown-overlay ${countdown === 'GO!' ? 'is-go' : ''}`} aria-live="assertive">
                                                       <span>{countdown}</span>
                                                  </div>
                                             )}
                                             {winner && phase === 'finished' && (
                                                  <div className="winner-overlay">
                                                       <div className="winner-confetti confetti-one" />
                                                       <div className="winner-confetti confetti-two" />
                                                       <div className="winner-card">
                                                            <div className="winner-medal"><Trophy size={26} fill="currentColor" /></div>
                                                            <p className="winner-kicker">THE CROWD GOES WILD</p>
                                                            <h3>We have a winner!</h3>
                                                            <p className="winner-name">{winner.name}</p>
                                                            <div className="winner-actions">
                                                                 <button className="button button-primary button-small" type="button" onClick={() => startRace(true)}><RotateCcw size={15} /> Replay</button>
                                                                 <button className="button button-light button-small" type="button" onClick={newRace}>New race</button>
                                                            </div>
                                                            <button className="winner-remove" type="button" onClick={() => startRace(false, racers.filter((racer) => racer.id !== winner.id))}>
                                                                 <Trash2 size={13} /> Race without {winner.name}
                                                            </button>
                                                       </div>
                                                  </div>
                                             )}
                                        </div>
                                        <div className="track-footer"><span><span className="track-dot" /> {ready ? 'TRACK READY' : 'LOADING TRACK'}</span><span>SEED {raceSeed || 'RANDOM'}</span></div>
                                   </div>

                                   <div className="arena-controls">
                                        <div className="main-controls">
                                             {phase === 'racing' || phase === 'paused' ? (
                                                  <button className="button button-primary start-button" type="button" onClick={pauseOrResume}>
                                                       {phase === 'paused' ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
                                                       {phase === 'paused' ? 'RESUME RACE' : 'PAUSE RACE'}
                                                  </button>
                                             ) : (
                                                  <button className="button button-primary start-button" type="button" disabled={!ready || racers.length < 2 || isLocked} onClick={() => startRace()}>
                                                       <Play size={18} fill="currentColor" /> {phase === 'finished' ? 'RACE AGAIN' : 'START RACE'}
                                                  </button>
                                             )}
                                             <button className="button button-outline" type="button" disabled={!ready || phase === 'countdown'} onClick={() => startRace()}>
                                                  <RotateCcw size={16} /> RESTART
                                             </button>
                                        </div>
                                   </div>
                              </section>

                              <section className="results-strip" aria-label="Race results">
                                   <div className="results-title"><Trophy size={18} /><div><strong>{winner ? 'FINISHING ORDER' : 'A LITTLE FRIENDLY COMPETITION'}</strong><span>{winner ? `Race seed: ${raceSeed}` : 'Every racer has an equal shot at the win.'}</span></div></div>
                                   {winner ? (
                                        <>
                                             <div className="podium-list">
                                                  {results.slice(0, 3).map((result) => <span className={`podium-place place-${result.place}`} key={result.id}><b>{formatNumber(result.place)}</b>{result.name}</span>)}
                                             </div>
                                             <button className="copy-button" type="button" onClick={() => void copyResults()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy results'}</button>
                                        </>
                                   ) : (
                                        <div className="results-note"><span className="note-cross">+</span><span>One ambulance. A whole lot of heart.</span></div>
                                   )}
                              </section>
                         </div>

                         <aside className="leaderboard-panel" aria-live="polite">
                              <div className="leaderboard-heading">
                                   <div>
                                        <div className="section-label"><span className="section-number">LIVE</span> TRACK POSITIONS</div>
                                        <h2>Leaderboard</h2>
                                   </div>
                                   <span className={`leaderboard-live ${phase === 'racing' ? 'is-live' : ''}`}>
                                        <span className="status-dot" />{phase === 'finished' ? 'FINAL' : phase === 'racing' ? 'LIVE' : phase === 'paused' ? 'PAUSED' : 'READY'}
                                   </span>
                              </div>
                              <div className="leaderboard-list" ref={leaderboardRef}>
                                   {liveStandings.map((standing) => {
                                        const character = CHARACTERS.find((entry) => entry.id === standing.characterId) ?? CHARACTERS[0]
                                        const hasFinished = standing.finished ?? results.some((result) => result.id === standing.id)
                                        return (
                                             <div className={`leader-row ${standing.place === 1 ? 'is-first' : ''} ${hasFinished ? 'has-finished' : ''}`} data-racer-id={standing.id} key={standing.id}>
                                                  <span className={`leader-rank rank-${standing.place <= 3 ? standing.place : 'other'}`}>{formatNumber(standing.place)}</span>
                                                  <span className="leader-avatar"><img src={character.animations.idle.frames[0]} alt="" /></span>
                                                  <span className="leader-name" title={standing.name}>{standing.name}</span>
                                                  <span className="leader-state">{hasFinished ? 'FIN' : phase === 'racing' ? 'RUN' : 'IDLE'}</span>
                                             </div>
                                        )
                                   })}
                              </div>
                              <div className="leaderboard-footer">
                                   <span><span className="track-dot" /> {phase === 'finished' ? 'ALL RACERS FINISHED' : 'RANKS UPDATE LIVE'}</span>
                                   <span>{racers.length} racers</span>
                              </div>
                         </aside>

                         <aside className="setup-panel" role={settingsOpen ? 'dialog' : undefined} aria-modal={settingsOpen || undefined} aria-hidden={!settingsOpen} aria-labelledby="crew-settings-title">
                              <div className="setup-heading">
                                   <div>
                                        <div className="section-label"><span className="section-number">01</span> RACE CREW & SETTINGS</div>
                                        <h2 id="crew-settings-title">Race setup</h2>
                                   </div>
                                   <div className="settings-panel-actions">
                                        <button className="add-button" type="button" title="Add racer" aria-label="Add racer" disabled={racers.length >= 30 || isLocked} onClick={addRacer}><Plus size={19} /></button>
                                        <button className="icon-button" type="button" onClick={() => setSettingsOpen(false)} aria-label="Close settings"><X size={19} /></button>
                                   </div>
                              </div>
                              <div className="quick-fill" aria-label="Quick fill racers">
                                   <span>QUICK FILL</span>
                                   {[5, 10, 20, 30].map((count) => <button type="button" key={count} className={racers.length === count ? 'quick-active' : ''} disabled={isLocked} onClick={() => fillRacers(count)}>{count}</button>)}
                              </div>
                              <div className="custom-fill">
                                   <label htmlFor="custom-racer-count">CUSTOM COUNT</label>
                                   <input id="custom-racer-count" type="number" min="2" max="30" value={customCount} disabled={isLocked} onChange={(event) => setCustomCount(event.target.value)} />
                                   <button type="button" disabled={isLocked} onClick={() => fillRacers(Number(customCount))}>Set</button>
                              </div>

                              <div className="roster" aria-label="Racer list">
                                   {racers.map((racer, index) => (
                                        <div className="racer-row" key={racer.id}>
                                             <span className="racer-index">{formatNumber(index + 1)}</span>
                                             <div className="racer-fields">
                                                  <input
                                                       className="racer-name"
                                                       aria-label={`Racer ${index + 1} name`}
                                                       value={racer.name}
                                                       maxLength={28}
                                                       disabled={isLocked}
                                                       onChange={(event) => updateRacer(racer.id, { name: event.target.value })}
                                                       onBlur={() => {
                                                            if (!racer.name.trim()) updateRacer(racer.id, { name: `Player ${formatNumber(index + 1)}` })
                                                       }}
                                                  />
                                                  <label className="character-select">
                                                       <span className="character-dot" />
                                                       <select aria-label={`Racer ${index + 1} character`} value={racer.characterId} disabled={isLocked} onChange={(event) => updateRacer(racer.id, { characterId: event.target.value })}>
                                                            {CHARACTERS.map((character) => <option value={character.id} key={character.id}>{character.name}</option>)}
                                                       </select>
                                                       <ChevronDown size={12} />
                                                  </label>
                                             </div>
                                             <div className="row-actions">
                                                  <button type="button" title="Move up" aria-label={`Move ${racer.name} up`} disabled={isLocked || index === 0} onClick={() => moveRacer(index, -1)}><ArrowUp size={13} /></button>
                                                  <button type="button" title="Move down" aria-label={`Move ${racer.name} down`} disabled={isLocked || index === racers.length - 1} onClick={() => moveRacer(index, 1)}><ArrowDown size={13} /></button>
                                                  <button type="button" className="remove-racer" title="Remove racer" aria-label={`Remove ${racer.name}`} disabled={isLocked || racers.length <= 2} onClick={() => setRacers((current) => current.filter((entry) => entry.id !== racer.id))}><Trash2 size={13} /></button>
                                             </div>
                                        </div>
                                   ))}
                              </div>

                              <div className="roster-tools">
                                   <button className="text-action" type="button" title={CHARACTERS.length < 2 ? 'Add more character assets to randomize.' : 'Randomly assign available characters'} disabled={isLocked || CHARACTERS.length < 2} onClick={randomAssign}><Shuffle size={14} /> Random characters</button>
                                   <details className="paste-names">
                                        <summary><ClipboardPaste size={14} /> Paste names <ChevronDown size={12} /></summary>
                                        <div className="paste-content">
                                             <textarea value={namesToImport} onChange={(event) => setNamesToImport(event.target.value)} placeholder={'One name per line\nAva\nLeo\nSam'} disabled={isLocked} />
                                             <button className="button button-primary button-import" type="button" disabled={isLocked || !namesToImport.trim()} onClick={applyNames}>Use names</button>
                                        </div>
                                   </details>
                              </div>

                              <div className="settings-divider" />
                              <div className="race-config-heading"><span className="section-number">02</span><span>RACE SETTINGS</span></div>
                              <label className="duration-setting">
                                   <span>Race pace <strong>{settings.durationSeconds}s</strong></span>
                                   <input type="range" min="8" max="30" step="1" value={settings.durationSeconds} onChange={(event) => updateSettings('durationSeconds', Number(event.target.value))} />
                                   <small>Places count only when a racer crosses the finish line.</small>
                              </label>
                              <label className="speed-control modal-speed-control">
                                   <span><span>RACE SPEED</span><strong>{settings.speed.toFixed(2)}×</strong></span>
                                   <input type="range" min="0.65" max="1.7" step="0.05" value={settings.speed} onChange={(event) => updateSettings('speed', Number(event.target.value))} aria-label="Race speed" />
                              </label>
                              <label className="seed-input">
                                   <span>RANDOM SEED <small>Optional, for a repeatable result</small></span>
                                   <input value={seed} onChange={(event) => setSeed(event.target.value)} placeholder="Leave blank for a surprise" maxLength={40} disabled={isLocked} />
                              </label>

                              <div className="settings-divider" />
                              <div className="setting-toggle"><span><strong>Sound effects</strong><small>Countdown and winner cues.</small></span><button type="button" role="switch" aria-label="Sound effects" aria-checked={soundOn} className={`toggle ${soundOn ? 'on' : ''}`} onClick={() => setSoundOn((on) => !on)}><span /></button></div>
                              <label className="modal-range"><span>Sound volume <strong>{Math.round(settings.volume * 100)}%</strong></span><input type="range" min="0" max="1" step="0.05" value={settings.volume} onChange={(event) => updateSettings('volume', Number(event.target.value))} /></label>
                              <div className="setting-toggle"><span><strong>Winner confetti</strong><small>Celebrate the finish with a burst of color.</small></span><button type="button" role="switch" aria-label="Winner confetti" aria-checked={settings.confetti} className={`toggle ${settings.confetti ? 'on' : ''}`} onClick={() => updateSettings('confetti', !settings.confetti)}><span /></button></div>
                              <div className="setting-toggle"><span><strong>Racer names</strong><small>Show names above each character.</small></span><button type="button" role="switch" aria-label="Racer names" aria-checked={settings.showNames} className={`toggle ${settings.showNames ? 'on' : ''}`} onClick={() => updateSettings('showNames', !settings.showNames)}><span /></button></div>
                              <div className="setting-toggle"><span><strong>Racer numbers</strong><small>Show lane numbers on the track.</small></span><button type="button" role="switch" aria-label="Racer numbers" aria-checked={settings.showNumbers} className={`toggle ${settings.showNumbers ? 'on' : ''}`} onClick={() => updateSettings('showNumbers', !settings.showNumbers)}><span /></button></div>

                              <div className="setup-footer">
                                   <span><span className="ready-icon"><Check size={12} /></span> {CHARACTERS.length} character available</span>
                                   <span>{racers.length}/30 racers</span>
                              </div>
                         </aside>
                    </section>

                    <footer className="page-footer"><span>MADE FOR BIG CHEERS & LITTLE LUCKY MOMENTS</span><span>LUCKY RACE <span className="footer-cross">+</span></span></footer>
               </main>

          </div>
     )
}

export default App