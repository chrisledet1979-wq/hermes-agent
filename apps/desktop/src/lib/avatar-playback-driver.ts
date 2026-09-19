// Drives $avatarViseme from whichever timing source a TTS playback path has
// available: precomputed Rhubarb cues synced to an audio clock (data-URL and
// client-direct paths, which have the whole buffer before/at playback start),
// or live amplitude off an AnalyserNode (the raw-PCM streaming path, which
// never has more than the samples already scheduled — see voice-playback.ts's
// openSpeechStream). Both return a stop function that resets to idle.

import { resetAvatarViseme, setAvatarViseme } from '@/store/avatar'

import type { MouthCue } from './avatar-lipsync'
import { visemeWeightsAtTime } from './avatar-lipsync'

/** Sync $avatarViseme to `getTimeSeconds()` against precomputed Rhubarb cues, each frame, until `stop()` is called. */
export function driveVisemeFromCues(cues: MouthCue[], getTimeSeconds: () => number): () => void {
  let stopped = false
  let raf = 0

  const tick = () => {
    if (stopped) {
      return
    }

    setAvatarViseme(visemeWeightsAtTime(cues, getTimeSeconds()))
    raf = requestAnimationFrame(tick)
  }

  raf = requestAnimationFrame(tick)

  return () => {
    stopped = true
    cancelAnimationFrame(raf)
    resetAvatarViseme()
  }
}

/** Sync $avatarViseme to live RMS amplitude off `analyser` — mouth-openness only, no phoneme shape, for playback paths with no pre-buffered audio to run Rhubarb against. */
export function driveVisemeFromAnalyser(analyser: AnalyserNode): () => void {
  let stopped = false
  let raf = 0
  const buffer = new Float32Array(analyser.fftSize)

  const tick = () => {
    if (stopped) {
      return
    }

    analyser.getFloatTimeDomainData(buffer)

    let sumSquares = 0

    for (let i = 0; i < buffer.length; i += 1) {
      sumSquares += buffer[i] * buffer[i]
    }

    const rms = Math.sqrt(sumSquares / buffer.length)
    // Rough calibration: conversational TTS RMS rarely exceeds ~0.3; clamp and
    // scale so normal speech reaches a visually open mouth without clipping.
    const openness = Math.min(1, rms * 4)

    setAvatarViseme(openness < 0.05 ? { basis: 1 } : { viseme_AA: openness, basis: 1 - openness })
    raf = requestAnimationFrame(tick)
  }

  raf = requestAnimationFrame(tick)

  return () => {
    stopped = true
    cancelAnimationFrame(raf)
    resetAvatarViseme()
  }
}
