export function openDialog(id: string) {
  document.querySelector<HTMLDialogElement>('#' + id)?.showModal()
}
export function closeDialog(id: string) {
  document.querySelector<HTMLDialogElement>('#' + id)?.close()
}
