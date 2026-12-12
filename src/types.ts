export interface Racer {
     id: string
     name: string
     characterId: string
}

export type CharacterAnimationState = 'idle' | 'run' | 'win'

export interface CharacterAnimationConfig {
     frames: string[]
     frameRate: number
     loop: boolean
}

export interface CharacterConfig {
     id: string
     name: string
     imagePath: string
     animations: Record<CharacterAnimationState, CharacterAnimationConfig>
     raceSize: number
     description: string
     accent: number
}

export type RacePhase = 'setup' | 'countdown' | 'racing' | 'paused' | 'finished'

export type RaceMode = 'distance' | 'timer'

export interface RaceSettings {
     mode: RaceMode
     durationSeconds: number
     speed: number
     showNames: boolean
     showNumbers: boolean
     confetti: boolean
     volume: number
}

export interface RaceResult {
     id: string
     name: string
     characterId: string
     place: number
     finished?: boolean
     finishTime?: number
     progress?: number
}