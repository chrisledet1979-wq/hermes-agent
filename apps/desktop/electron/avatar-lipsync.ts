// Rhubarb Lip Sync execution for the Nova avatar: takes a WAV buffer from the
// renderer (already transcoded from whatever the TTS provider returned),
// shells out to the native `rhubarb` binary, and returns parsed mouth-cue
// timing data. Same execFile-wrapped-in-Promise + temp-file shape as
// git-worktree-ops.ts's runGit, since this is the same kind of "hand a
// buffer to a native CLI, parse its JSON" operation.

import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export interface MouthCue {
  start: number
  end: number
  value: string
}

interface RhubarbOutput {
  metadata: { duration: number }
  mouthCues: MouthCue[]
}

function runRhubarb(rhubarbBin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      rhubarbBin,
      args,
      { windowsHide: true, timeout: 30_000, maxBuffer: 8 * 1024 * 1024 },
      (err, _stdout, stderr) => {
        if (err) {
          ;(err as Error & { stderr?: string }).stderr = String(stderr || '')
          reject(err)

          return
        }

        resolve()
      }
    )
  })
}

export async function analyzeLipSync(wavBuffer: Buffer, rhubarbBin: string): Promise<MouthCue[]> {
  const tag = crypto.randomUUID()
  const inPath = path.join(os.tmpdir(), `hermes-avatar-${tag}.wav`)
  const outPath = path.join(os.tmpdir(), `hermes-avatar-${tag}.json`)

  try {
    await fs.writeFile(inPath, wavBuffer)
    await runRhubarb(rhubarbBin, ['-f', 'json', inPath, '-o', outPath])

    const raw = await fs.readFile(outPath, 'utf8')
    const parsed = JSON.parse(raw) as RhubarbOutput

    return parsed.mouthCues || []
  } finally {
    await fs.rm(inPath, { force: true }).catch(() => undefined)
    await fs.rm(outPath, { force: true }).catch(() => undefined)
  }
}
