/**
 * Shrink phone photos before upload: max 1280px, JPEG ~0.82. Keeps uploads fast on mobile data.
 * With `exact`, a smaller photo is enlarged too, so every photo comes out exactly `maxSide` on its long side.
 */
export async function compressImage(file: File, maxSide = 1280, exact = false): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/heic') return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const fit = maxSide / Math.max(bitmap.width, bitmap.height);
  const scale = exact ? fit : Math.min(1, fit);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', 0.82));
}
