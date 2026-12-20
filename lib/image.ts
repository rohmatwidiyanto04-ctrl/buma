// Mengecilkan foto nota dari HP sebelum diunggah (hemat penyimpanan)
export async function compressImage(file: File, maxSide = 1280, quality = 0.7): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('Foto tidak bisa diproses'))), 'image/jpeg', quality)
  )
}
