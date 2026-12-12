export interface RacePlan {
     seed: string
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

export const createRacePlan = (requestedSeed = ''): RacePlan => {
     const seed = requestedSeed.trim() || Math.floor(Math.random() * 2 ** 32).toString(36)
     return { seed }
}