/** Shrink phone photos before upload: max 1280px, JPEG ~0.82. Keeps uploads fast on mobile data. */
export async function compressImage(file: File, maxSide = 1280): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/heic') return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', 0.82));
}
