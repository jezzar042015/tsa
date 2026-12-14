/**
 * Getting a backup file out of the browser:
 * - desktop Chrome/Edge: the save-file dialog (`showSaveFilePicker`);
 * - phones (coarse pointer) that can share files: the share sheet, so it can go to Drive,
 *   Messenger or email;
 * - anything else: a normal download.
 */

/**
 * `fallback`: the save dialog was refused by the browser (e.g. Chrome won't write to the
 * chosen folder: NotAllowedError), so the file went to Downloads instead.
 */
export type SaveOutcome = 'saved' | 'shared' | 'downloaded' | 'fallback' | 'cancelled'

interface WritableFile {
  write(data: Blob): Promise<void>
  close(): Promise<void>
}
interface FileHandle {
  createWritable(): Promise<WritableFile>
}
type SavePicker = (opts: {
  suggestedName: string
  types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<FileHandle>

const JSON_TYPE = 'application/json'

function savePicker(): SavePicker | null {
  const w = window as unknown as { showSaveFilePicker?: SavePicker }
  return typeof w.showSaveFilePicker === 'function' ? w.showSaveFilePicker.bind(window) : null
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

/** Downloads a file (an `<a download>` click). */
export function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  document.body.append(a)
  a.click()
  a.remove()
  // Give the browser a moment to start the download before freeing the URL.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Saves the text that `make` builds. The save dialog opens before `make` runs, so it still
 * counts as a reaction to the tap; the share sheet needs the file first.
 */
export async function saveBackupFile(
  fileName: string,
  make: () => Promise<string>,
): Promise<SaveOutcome> {
  // The text is made once, whichever way the file ends up being saved.
  let text: string | null = null
  const content = async () => (text ??= await make())

  const picker = savePicker()
  if (picker) {
    let handle: FileHandle
    try {
      handle = await picker({
        suggestedName: fileName,
        types: [{ description: 'TSA backup', accept: { [JSON_TYPE]: ['.json'] } }],
      })
    } catch (e) {
      if (isAbort(e)) return 'cancelled'
      // The dialog itself was refused (policy, security): download instead.
      console.warn('Save dialog unavailable, downloading the backup instead', e)
      download(new Blob([await content()], { type: JSON_TYPE }), fileName)
      return 'fallback'
    }
    try {
      const writable = await handle.createWritable()
      await writable.write(new Blob([await content()], { type: JSON_TYPE }))
      await writable.close()
      return 'saved'
    } catch (e) {
      // Chrome can refuse to write to the chosen folder (NotAllowedError, e.g. a protected
      // Windows folder). The backup still matters more than where it goes: download it.
      console.warn('Couldn’t write to the chosen file, downloading the backup instead', e)
      download(new Blob([await content()], { type: JSON_TYPE }), fileName)
      return 'fallback'
    }
  }

  const blob = new Blob([await content()], { type: JSON_TYPE })
  const phone = window.matchMedia?.('(pointer: coarse)').matches ?? false
  if (phone && typeof navigator.canShare === 'function') {
    const file = new File([blob], fileName, { type: JSON_TYPE })
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'TSA backup' })
        return 'shared'
      } catch (e) {
        if (isAbort(e)) return 'cancelled'
        // Share refused (e.g. the tap was too long ago): fall back to a download.
      }
    }
  }
  download(blob, fileName)
  return 'downloaded'
}
