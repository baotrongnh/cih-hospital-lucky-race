import type { CharacterConfig } from '../types'

const getFrames = (state: 'idle' | 'run' | 'win', count: number) =>
     Array.from({ length: count }, (_, index) =>
          `/assets/characters/ambulance/${state}/${state}_${String(index + 1).padStart(2, '0')}.png`,
     )

export const CHARACTERS: CharacterConfig[] = [
     {
          id: 'ambulance',
          name: 'Xe cứu thương',
          imagePath: '/assets/characters/ambulance/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật xe cứu thương hoạt hình',
          accent: 0xf44354,
     },
]

export const getCharacter = (id: string) =>
     CHARACTERS.find((character) => character.id === id) ?? CHARACTERS[0]