/* Make a profile picture: the centre square of the photo, 512 × 512, so it is small and fits the round frame. */

/** The centre square of a w × h photo */
export function squareCrop(w: number, h: number): { sx: number; sy: number; size: number } {
  const size = Math.min(w, h)
  return { sx: Math.floor((w - size) / 2), sy: Math.floor((h - size) / 2), size }
}

/** A `px` × `px` JPEG (quality 0.85) of the photo's centre square */
export async function squarePicture(file: File, px = 512): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const { sx, sy, size } = squareCrop(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = px
    canvas.height = px
    const ctx = canvas.getContext('2d')!
    // White behind see-through PNGs, so they don't turn black as JPEG
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, px, px)
    ctx.drawImage(bitmap, sx, sy, size, size, 0, 0, px, px)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85))
    if (!blob) throw new Error('We couldn’t read that photo. Try another one.')
    return blob
  } finally {
    bitmap.close()
  }
}
