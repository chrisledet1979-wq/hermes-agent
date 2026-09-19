import { describe, expect, it } from 'vitest'

import { RHUBARB_TO_VISEME, visemeWeightsAtTime, wavFromAudioBuffer } from './avatar-lipsync'

function fakeAudioBuffer(samples: Float32Array, sampleRate = 44_100): AudioBuffer {
  return {
    sampleRate,
    length: samples.length,
    numberOfChannels: 1,
    getChannelData: () => samples
  } as unknown as AudioBuffer
}

describe('wavFromAudioBuffer', () => {
  it('round-trips known PCM samples through the WAV header + data', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1])
    const wav = wavFromAudioBuffer(fakeAudioBuffer(samples, 16_000))
    const view = new DataView(wav)

    expect(String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))).toBe('RIFF')
    expect(String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))).toBe('WAVE')
    expect(view.getUint32(24, true)).toBe(16_000) // sample rate
    expect(view.getUint16(22, true)).toBe(1) // mono
    expect(view.getUint16(34, true)).toBe(16) // bits per sample
    expect(view.getUint32(40, true)).toBe(samples.length * 2) // data size

    const decoded = new Int16Array(samples.length)

    for (let i = 0; i < samples.length; i += 1) {
      decoded[i] = view.getInt16(44 + i * 2, true)
    }

    expect(decoded[0]).toBe(0)
    expect(decoded[1]).toBeCloseTo(0.5 * 0x7fff, -1)
    expect(decoded[2]).toBeCloseTo(-0.5 * 0x8000, -1)
    expect(decoded[3]).toBe(0x7fff)
    expect(decoded[4]).toBe(-0x8000)
  })

  it('downmixes multi-channel audio by averaging', () => {
    const buffer = {
      sampleRate: 8_000,
      length: 2,
      numberOfChannels: 2,
      getChannelData: (channel: number) => (channel === 0 ? new Float32Array([1, 1]) : new Float32Array([-1, -1]))
    } as unknown as AudioBuffer

    const wav = wavFromAudioBuffer(buffer)
    const view = new DataView(wav)

    expect(view.getInt16(44, true)).toBe(0)
    expect(view.getInt16(46, true)).toBe(0)
  })
})

describe('RHUBARB_TO_VISEME', () => {
  it('maps every Rhubarb mouth shape (A-X) to one of Nova’s morph targets', () => {
    const shapes = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X']

    for (const shape of shapes) {
      expect(RHUBARB_TO_VISEME[shape]).toBeDefined()
    }
  })
})

describe('visemeWeightsAtTime', () => {
  it('returns idle basis weight with no cues', () => {
    expect(visemeWeightsAtTime([], 1)).toEqual({ basis: 1 })
  })

  it('holds the active cue’s viseme at full weight outside the blend window', () => {
    const cues = [
      { start: 0, end: 1, value: 'D' },
      { start: 1, end: 2, value: 'X' }
    ]

    expect(visemeWeightsAtTime(cues, 0.2)).toEqual({ viseme_AA: 1 })
  })

  it('cross-fades into the next cue inside the trailing blend window', () => {
    const cues = [
      { start: 0, end: 1, value: 'D' },
      { start: 1, end: 2, value: 'F' }
    ]

    const weights = visemeWeightsAtTime(cues, 0.98)

    expect(weights.viseme_AA).toBeGreaterThan(0)
    expect(weights.viseme_AA).toBeLessThan(1)
    expect(weights.viseme_U).toBeGreaterThan(0)
    expect((weights.viseme_AA ?? 0) + (weights.viseme_U ?? 0)).toBeCloseTo(1)
  })

  it('holds the last cue’s viseme past the end of the timeline', () => {
    const cues = [{ start: 0, end: 1, value: 'A' }]

    expect(visemeWeightsAtTime(cues, 5)).toEqual({ viseme_MBP: 1 })
  })
})
