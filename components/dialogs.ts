import type { Phase } from '../shared/protocol'
import { roomPromise } from '../client/storage'

export function openDialog(id: string) {
  document.querySelector<HTMLDialogElement>('#' + id)?.showModal()
}
export function closeDialog(id: string) {
  document.querySelector<HTMLDialogElement>('#' + id)?.close()
}

export function promiseDialog(roomId?: string) {
  const dialog = document.querySelector<HTMLDialogElement>('#promise')!
  const button = dialog.querySelector<HTMLButtonElement>('.primary')!
  const promise = roomPromise(roomId)
  let phase: Phase = 'lobby'
  const sync = () => {
    if (promise.acknowledged() || phase === 'lobby' || phase === 'ended') {
      if (dialog.open) dialog.close()
    } else if (!dialog.open) {
      dialog.showModal()
      button.focus()
    }
  }
  dialog.oncancel = (event) => event.preventDefault()
  // Browsers let a second Escape through whatever `cancel` says, so open it again.
  dialog.onclose = sync
  button.onclick = () => {
    promise.accept()
    dialog.close()
  }
  return (next: Phase) => {
    phase = next
    sync()
  }
}
