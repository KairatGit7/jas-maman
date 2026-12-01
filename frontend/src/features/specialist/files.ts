export const attachmentLimit = 10 * 1024 * 1024
export const photoLimit = 4 * 1024 * 1024
export const photoTypes = ['image/jpeg', 'image/png', 'image/webp']
export const fileTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
export const validPhoto = (file: File) => photoTypes.includes(file.type) && file.size > 0 && file.size <= photoLimit
export const validAttachment = (file: File) => fileTypes.includes(file.type) && file.size > 0 && file.size <= attachmentLimit

export function downloadBlob(blob: Blob, name: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = name.replace(/[\\/\u0000-\u001f]/g, '-').slice(0, 160)
  link.hidden = true
  const parent = document.querySelector('dialog[open]') ?? document.body
  parent.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
