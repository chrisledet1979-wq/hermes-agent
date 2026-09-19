// IPC surface for the Nova avatar's lip sync: the renderer already transcoded
// TTS audio to WAV (it owns audio decode), main just shells out to the native
// Rhubarb binary and hands back mouth-cue timing. Extracted the same way
// git-ipc.ts extracts the git-driven handlers, with the binary resolver
// injected so main.ts stays the single place that knows how to find it.
import { ipcMain } from 'electron'

import { analyzeLipSync } from './avatar-lipsync'

export interface AvatarIpcDeps {
  resolveRhubarbBinary: () => string | null
}

export function registerAvatarIpc({ resolveRhubarbBinary }: AvatarIpcDeps) {
  // wavBuffer arrives as an ArrayBuffer over structured clone; Buffer.from
  // copies it into a Node Buffer for fs/child_process use. Rejects to the
  // renderer (as a promise rejection) when rhubarb isn't installed or the
  // binary errors, so the caller can fall back to amplitude-only mouth
  // movement instead of silently hanging.
  ipcMain.handle('hermes:avatar:lipsync', async (_event, wavBuffer: ArrayBuffer) => {
    const rhubarbBin = resolveRhubarbBinary()

    if (!rhubarbBin) {
      throw new Error('Rhubarb Lip Sync binary not found')
    }

    return analyzeLipSync(Buffer.from(wavBuffer), rhubarbBin)
  })
}
