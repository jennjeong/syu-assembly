/** 창을 연다. 브라우저가 첫 단추를 저절로 골라 테두리를 그리지 않도록 창 자체에 초점을 둔다. 키보드로 Tab을 누르면 첫 단추부터 고를 수 있다. */
export function show(dialog: HTMLDialogElement | null) {
  if (!dialog || dialog.open) return
  dialog.tabIndex = -1
  dialog.showModal()
  dialog.focus()
}
