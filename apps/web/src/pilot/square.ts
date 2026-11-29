/* Crop a picture to a centred square and shrink it, so uploads are small (the server accepts up to 1 MB) */

/** The biggest centred square inside a w × h picture */
export function squareCrop(w: number, h: number): { sx: number; sy: number; size: number } {
  const size = Math.min(w, h)
  return { sx: Math.round((w - size) / 2), sy: Math.round((h - size) / 2), size }
}

/** Centre-crop to a square, scale to px × px, return a JPEG (quality 0.85) */
export async function squarePicture(file: File, px = 512): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('That file isn’t a picture we can read. Choose a JPEG, PNG or WebP photo.'))
      i.src = url
    })
    const { sx, sy, size } = squareCrop(img.naturalWidth, img.naturalHeight)
    const out = Math.min(px, size)
    const canvas = document.createElement('canvas')
    canvas.width = out
    canvas.height = out
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser can’t prepare the picture. Try another browser.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, out, out)
    ctx.drawImage(img, sx, sy, size, size, 0, 0, out, out)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) throw new Error('Couldn’t prepare the picture. Try a different one.')
    return blob
  } finally {
    URL.revokeObjectURL(url)
  }
}
