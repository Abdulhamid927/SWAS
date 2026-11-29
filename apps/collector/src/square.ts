/* Cut a picked photo down to a small centred square before it is sent (phone photos are several MB) */

/** The biggest centred square that fits in a w × h picture */
export function squareCrop(w: number, h: number): { sx: number; sy: number; size: number } {
  const size = Math.min(w, h)
  return { sx: Math.round((w - size) / 2), sy: Math.round((h - size) / 2), size }
}

/** The picked photo as a px × px JPEG (quality 0.85), cropped from the middle */
export async function squarePicture(file: File, px = 512): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  try {
    const { sx, sy, size } = squareCrop(bmp.width, bmp.height)
    const out = Math.min(px, size)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = out
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    // White behind see-through PNGs, so they don't turn black as JPEG
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, out, out)
    ctx.drawImage(bmp, sx, sy, size, size, 0, 0, out, out)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85))
    if (!blob) throw new Error('no picture')
    return blob
  } finally {
    bmp.close()
  }
}
