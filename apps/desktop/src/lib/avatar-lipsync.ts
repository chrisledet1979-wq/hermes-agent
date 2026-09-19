// Nova avatar lip sync: transcode TTS audio (always MP3 or PCM in this app —
// see voice-playback.ts) to WAV so the main process can hand it to Rhubarb,
// then map Rhubarb's mouth-shape letters onto Nova's viseme morph targets
// (viseme_AA/E/I/O/U/MBP + basis — see ~/hermes-workspace/nova-avatar/README.md;
// the model is plain glTF, not VRM, so there's no standard expression-name set
// to lean on here).

export interface MouthCue {
  start: number
  end: number
  value: string
}

/** Nova's morph target names, driven directly (no VRM expression manager). */
export type VisemeName = 'basis' | 'viseme_AA' | 'viseme_E' | 'viseme_I' | 'viseme_O' | 'viseme_U' | 'viseme_MBP'

export const NOVA_VISEME_NAMES: readonly VisemeName[] = [
  'basis',
  'viseme_AA',
  'viseme_E',
  'viseme_I',
  'viseme_O',
  'viseme_U',
  'viseme_MBP'
]

// Rhubarb's Preston Blair-derived A–X mouth shapes, mapped to the closest of
// Nova's six hand-authored visemes. Not a 1:1 phonetic match (Nova has 6
// shapes, Rhubarb distinguishes 9) — chosen for visual closeness: A/closed
// consonants → MBP, D/wide-open vowels → AA, F/rounded → U, etc.
export const RHUBARB_TO_VISEME: Record<string, VisemeName> = {
  A: 'viseme_MBP', // closed (M, B, P)
  B: 'basis', // slightly open, teeth together (most consonants)
  C: 'viseme_E', // open-mid (EH, AE)
  D: 'viseme_AA', // wide open (AA, AH)
  E: 'viseme_O', // open, rounded (AO, ER)
  F: 'viseme_U', // puckered (UW, OW, W)
  G: 'viseme_I', // teeth-on-lip (F, V) — closest available shape
  H: 'viseme_I', // tongue-up (L) — closest available shape
  X: 'basis' // rest/idle
}

/** Cross-fade window between consecutive mouth cues, in seconds. */
export const VISEME_BLEND_SECONDS = 0.06

/** Current blend weights for all six visemes, keyed by name (0..1 each). */
export type VisemeWeights = Partial<Record<VisemeName, number>>

/** The target viseme (with full weight) for the cue active at `time`, blended toward the next cue inside the trailing VISEME_BLEND_SECONDS window. */
export function visemeWeightsAtTime(cues: MouthCue[], time: number): VisemeWeights {
  if (cues.length === 0) {
    return { basis: 1 }
  }

  const index = cues.findIndex(cue => time >= cue.start && time < cue.end)
  const cue = index === -1 ? cues[cues.length - 1] : cues[index]
  const next = index === -1 ? null : cues[index + 1]
  const current = RHUBARB_TO_VISEME[cue.value] || 'basis'

  if (!next) {
    return { [current]: 1 }
  }

  const remaining = cue.end - time

  if (remaining >= VISEME_BLEND_SECONDS) {
    return { [current]: 1 }
  }

  const nextViseme = RHUBARB_TO_VISEME[next.value] || 'basis'

  if (nextViseme === current) {
    return { [current]: 1 }
  }

  const blend = 1 - remaining / VISEME_BLEND_SECONDS

  return { [current]: 1 - blend, [nextViseme]: blend }
}

/** Encode a decoded AudioBuffer as a 16-bit PCM WAV file (mono, downmixed if the source has more channels — Rhubarb only needs intelligible speech, not the original mix). */
export function wavFromAudioBuffer(buffer: AudioBuffer): ArrayBuffer {
  const sampleRate = buffer.sampleRate
  const length = buffer.length
  const channels = buffer.numberOfChannels

  const mono = new Float32Array(length)

  for (let channel = 0; channel < channels; channel += 1) {
    const data = buffer.getChannelData(channel)

    for (let i = 0; i < length; i += 1) {
      mono[i] += data[i] / channels
    }
  }

  const bytesPerSample = 2
  const dataSize = length * bytesPerSample
  const out = new ArrayBuffer(44 + dataSize)
  const view = new DataView(out)

  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i))
    }
  }

  writeString(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeString(8, 'WAVE')
  writeString(12, 'fmt ')
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * bytesPerSample, true) // byte rate
  view.setUint16(32, bytesPerSample, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeString(36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44

  for (let i = 0; i < length; i += 1) {
    const sample = Math.max(-1, Math.min(1, mono[i]))
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
    offset += bytesPerSample
  }

  return out
}

/**
 * Decode arbitrary TTS audio bytes (MP3 in this app), transcode to WAV, and
 * run it through Rhubarb via the Electron bridge. Returns null (never
 * throws) when decoding or the IPC call fails — callers fall back to
 * amplitude-only mouth movement rather than losing playback over a lip-sync
 * failure.
 */
export async function analyzeLipSyncForAudio(bytes: ArrayBuffer): Promise<MouthCue[] | null> {
  const bridge = window.hermesDesktop?.avatar

  if (!bridge) {
    return null
  }

  try {
    const context = new AudioContext()
    const decoded = await context.decodeAudioData(bytes.slice(0))
    void context.close().catch(() => undefined)

    const wav = wavFromAudioBuffer(decoded)

    return await bridge.analyzeLipSync(wav)
  } catch {
    return null
  }
}
