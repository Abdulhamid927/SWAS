/* Shrink a photo on the phone before it is sent: about 200 KB, so it is quick on mobile data. */

/** The size that keeps the photo's shape with its longest side no more than `max` */
export function fitInside(w: number, h: number, max: number): [number, number] {
  const longest = Math.max(w, h)
  if (longest <= max) return [w, h]
  const k = max / longest
  return [Math.round(w * k), Math.round(h * k)]
}

const toBlob = (c: HTMLCanvasElement, quality: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', quality))

/** A JPEG of the photo no bigger than `targetBytes` where possible: longest side 1280 then 960, quality 0.8 down to 0.5 */
export async function shrinkPhoto(file: File, targetBytes = 200_000): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  let best: Blob | null = null
  try {
    for (const max of [1280, 960]) {
      const [w, h] = fitInside(bitmap.width, bitmap.height, max)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
      for (const q of [0.8, 0.7, 0.6, 0.5]) {
        const blob = await toBlob(canvas, q)
        if (!blob) continue
        best = blob
        if (blob.size <= targetBytes) return blob
      }
    }
  } finally {
    bitmap.close()
  }
  if (!best) throw new Error('We couldn’t read that photo. Try another one.')
  return best
}
