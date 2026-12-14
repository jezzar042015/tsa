import { ref } from 'vue'
import { defineStore } from 'pinia'

export type ToastKind = 'success' | 'error'

/** A button on the toast, such as "Undo". Running it dismisses the toast. */
export interface ToastAction {
  label: string
  run: () => void | Promise<unknown>
}

export interface Toast {
  id: number
  kind: ToastKind
  message: string
  action?: ToastAction
}

export interface ToastOptions {
  action?: ToastAction
  /** How long it stays, in ms. */
  duration?: number
}

const DURATION_MS: Record<ToastKind, number> = { success: 4000, error: 7000 }

/** How long an Undo toast stays. */
export const UNDO_MS = 6000

/** Short messages shown in the toast area (bottom of the screen). */
export const useToast = defineStore('toast', () => {
  const toasts = ref<Toast[]>([])
  let nextId = 1

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  function show(kind: ToastKind, message: string, opts: ToastOptions = {}): number {
    const id = nextId++
    // Keep the newest three so a burst of errors can't fill the screen.
    toasts.value = [...toasts.value.slice(-2), { id, kind, message, action: opts.action }]
    setTimeout(() => dismiss(id), opts.duration ?? DURATION_MS[kind])
    return id
  }

  /** Runs the toast's action once and dismisses it. */
  async function runAction(id: number) {
    const t = toasts.value.find((x) => x.id === id)
    if (!t?.action) return
    dismiss(id)
    await t.action.run()
  }

  return {
    toasts,
    dismiss,
    runAction,
    success: (message: string, opts?: ToastOptions) => show('success', message, opts),
    error: (message: string, opts?: ToastOptions) => show('error', message, opts),
  }
})
