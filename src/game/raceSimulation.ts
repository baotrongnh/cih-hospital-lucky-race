import type { Racer } from '../types'

export interface RacePlan {
     seed: string
     order: string[]
}

const hashSeed = (value: string) => {
     let hash = 2166136261
     for (let index = 0; index < value.length; index += 1) {
          hash ^= value.charCodeAt(index)
          hash = Math.imul(hash, 16777619)
     }
     return hash >>> 0 || 1
}

export const createSeededRandom = (seed: string) => {
     let state = hashSeed(seed)
     return () => {
          state ^= state << 13
          state ^= state >>> 17
          state ^= state << 5
          return (state >>> 0) / 4294967296
     }
}

export const createRacePlan = (racers: Racer[], requestedSeed = ''): RacePlan => {
     const seed = requestedSeed.trim() || Math.floor(Math.random() * 2 ** 32).toString(36)
     const random = createSeededRandom(seed)
     const order = racers.map((racer) => racer.id)

     for (let index = order.length - 1; index > 0; index -= 1) {
          const swapIndex = Math.floor(random() * (index + 1))
               ;[order[index], order[swapIndex]] = [order[swapIndex], order[index]]
     }

     return { seed, order }
}