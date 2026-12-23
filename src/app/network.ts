import { useSyncExternalStore } from 'react'

function subscribeNetwork(notify: () => void) {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => {
    window.removeEventListener('online', notify)
    window.removeEventListener('offline', notify)
  }
}

export function useOnline() {
  return useSyncExternalStore(subscribeNetwork, () => navigator.onLine)
}
