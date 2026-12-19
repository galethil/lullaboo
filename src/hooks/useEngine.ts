import { useSyncExternalStore } from 'react'
import { engine } from '../audio/engine'

export function useEngine() {
  return useSyncExternalStore(engine.subscribe, engine.getState)
}
