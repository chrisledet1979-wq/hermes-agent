/**
 * Nova avatar — a device-local display preference (each computer keeps its
 * own, off by default), not gateway config, so it's a plain persisted atom
 * like keep-awake.ts rather than routed through the profile-synced
 * HermesConfigRecord settings. No Electron-side mirror: unlike keep-awake
 * (which backs a real OS power-save blocker main owns), whether the avatar
 * renders is purely a renderer-side concern.
 */

import { atom } from 'nanostores'

import type { VisemeWeights } from '@/lib/avatar-lipsync'
import { persistBoolean, storedBoolean } from '@/lib/storage'

const ENABLED_KEY = 'hermes.desktop.avatarEnabled.v1'

export const $avatarEnabled = atom<boolean>(typeof window === 'undefined' ? false : storedBoolean(ENABLED_KEY, false))

export function setAvatarEnabled(on: boolean): void {
  $avatarEnabled.set(on)
}

if (typeof window !== 'undefined') {
  $avatarEnabled.subscribe(on => {
    persistBoolean(ENABLED_KEY, on)
  })
}

/** Current per-frame viseme blend weights, written by the playback driver in voice-playback.ts, read by nova-viewer.tsx's render loop. Idle (basis=1) when nothing is speaking. */
export const $avatarViseme = atom<VisemeWeights>({ basis: 1 })

export function setAvatarViseme(weights: VisemeWeights): void {
  $avatarViseme.set(weights)
}

export function resetAvatarViseme(): void {
  $avatarViseme.set({ basis: 1 })
}
