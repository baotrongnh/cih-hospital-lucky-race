import type { CharacterConfig } from '../types'

const getFrames = (characterId: string, state: 'idle' | 'run' | 'win', count: number) =>
     Array.from({ length: count }, (_, index) =>
          `/assets/characters/${characterId}/${state}/${state}_${String(index + 1).padStart(2, '0')}.png`,
     )

export const CHARACTERS: CharacterConfig[] = [
     {
          id: 'ambulance',
          name: 'Xe cứu thương',
          imagePath: '/assets/characters/ambulance/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('ambulance', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('ambulance', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('ambulance', 'win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật xe cứu thương hoạt hình',
          accent: 0xf44354,
     },
     {
          id: 'doctor',
          name: 'Bác sĩ',
          imagePath: '/assets/characters/doctor/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('doctor', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('doctor', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('doctor', 'win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật bác sĩ hoạt hình',
          accent: 0x2878d0,
     },
     {
          id: 'nurse',
          name: 'Y tá',
          imagePath: '/assets/characters/nurse/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('nurse', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('nurse', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('nurse', 'win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật y tá hoạt hình',
          accent: 0xe87587,
     },
     {
          id: 'oxygen-tank',
          name: 'Bình oxy',
          imagePath: '/assets/characters/oxygen-tank/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('oxygen-tank', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('oxygen-tank', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('oxygen-tank', 'win', 5), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật bình oxy hoạt hình',
          accent: 0x1bbca3,
     },
     {
          id: 'capsule',
          name: 'Viên thuốc',
          imagePath: '/assets/characters/capsule/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('capsule', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('capsule', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('capsule', 'win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật viên thuốc hoạt hình',
          accent: 0xf44354,
     },
     {
          id: 'mask',
          name: 'Khẩu trang',
          imagePath: '/assets/characters/mask/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('mask', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('mask', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('mask', 'win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật khẩu trang hoạt hình',
          accent: 0x35a9e8,
     },
     {
          id: 'stethoscope',
          name: 'Ống nghe',
          imagePath: '/assets/characters/stethoscope/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('stethoscope', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('stethoscope', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('stethoscope', 'win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật ống nghe hoạt hình',
          accent: 0x2357aa,
     },
     {
          id: 'vaccine-vial',
          name: 'Lọ vắc-xin',
          imagePath: '/assets/characters/vaccine-vial/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('vaccine-vial', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('vaccine-vial', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('vaccine-vial', 'win', 7), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật lọ vắc-xin hoạt hình',
          accent: 0x3177dc,
     },
     {
          id: 'wheelchair',
          name: 'Xe lăn',
          imagePath: '/assets/characters/wheelchair/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('wheelchair', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('wheelchair', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('wheelchair', 'win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật xe lăn hoạt hình',
          accent: 0x1e6dcc,
     },
     {
          id: 'syringe',
          name: 'Ống tiêm',
          imagePath: '/assets/characters/syringe/idle/idle_01.png',
          animations: {
               idle: { frames: getFrames('syringe', 'idle', 3), frameRate: 4, loop: true },
               run: { frames: getFrames('syringe', 'run', 8), frameRate: 12, loop: true },
               win: { frames: getFrames('syringe', 'win', 6), frameRate: 7, loop: true },
          },
          raceSize: 112,
          description: 'Nhân vật ống tiêm hoạt hình',
          accent: 0x2979d1,
     },
]

export const getCharacter = (id: string) =>
     CHARACTERS.find((character) => character.id === id) ?? CHARACTERS[0]