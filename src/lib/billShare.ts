import { attachmentName, type Attachment } from './attachments'
import { sendWhatsAppDocument } from './printServer'
import { shareFile } from './shareImage'

/**
 * The photo on screen as a JPG, turned the way it is shown. A JPG not turned
 * goes as it is; the pencil marks never go with it.
 */
async function photoJpeg(url: string, rotation: number): Promise<Blob> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Could not fetch this photo. Please try again.')
  const blob = await response.blob()
  if (blob.type === 'image/jpeg' && rotation === 0) return blob
  const image = await createImageBitmap(blob)
  const turned = rotation % 180 !== 0
  const canvas = document.createElement('canvas')
  canvas.width = turned ? image.height : image.width
  canvas.height = turned ? image.width : image.height
  const context = canvas.getContext('2d')!
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate(rotation * Math.PI / 180)
  context.drawImage(image, -image.width / 2, -image.height / 2)
  image.close()
  const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .9))
  if (!jpeg) throw new Error('Could not make the JPG. Please try again.')
  return jpeg
}

/** The file as it is stored, saved to this device. */
export async function downloadAttachment(file: Attachment & { url?: string | null }, index = 0) {
  if (!file.url) return
  const response = await fetch(file.url)
  if (!response.ok) throw new Error('Could not download this file. Please try again.')
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = attachmentName({ ...file, contentType: blob.type || file.contentType }, index)
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Give the browser time to begin the download before releasing the URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Pages of a bill into the Shiv Hardware WhatsApp group, one after another.
 * Where the shop PC cannot be reached, the phone's share sheet (or a saved
 * file) takes them instead. True when they went to the group.
 */
export async function sendPagesToGroup(pages: { url: string; turn: number; name: string }[], note: (text: string) => void): Promise<boolean> {
  const jpegs: { blob: Blob; name: string }[] = []
  for (const page of pages) {
    jpegs.push({ blob: await photoJpeg(page.url, page.turn), name: page.name.replace(/\.[a-z0-9]{2,5}$/i, '') + '.jpg' })
  }
  try {
    for (const [i, jpeg] of jpegs.entries()) {
      note(jpegs.length > 1 ? `Sending ${i + 1} of ${jpegs.length}…` : 'Sending to group…')
      await sendWhatsAppDocument('group', jpeg.blob, jpeg.name)
    }
  } catch (error) {
    note('')
    const message = error instanceof Error ? error.message : String(error)
    if (!(error instanceof TypeError) && !/Cannot find Shiv Print Server/.test(message)) throw new Error('Not sent on WhatsApp: ' + message)
    const files = jpegs.map((j) => new File([j.blob], j.name, { type: 'image/jpeg' }))
    if (navigator.canShare?.({ files })) await navigator.share({ files }).catch(() => undefined)
    else for (const j of jpegs) await shareFile(j.blob, j.name, 'image/jpeg')
    return false
  }
  note(jpegs.length > 1 ? `Sent ${jpegs.length} pages to group` : 'Sent to group')
  return true
}
