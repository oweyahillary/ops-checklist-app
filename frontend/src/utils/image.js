/**
 * utils/image.js
 *
 * downscaleImage(file, maxEdge, quality) -> Promise<File>
 *   Shrinks a photo to a max edge (default 1280px) and re-encodes it as JPEG
 *   so uploads stay small on mobile data. A phone photo is often 3–8 MB; this
 *   typically brings it under ~300 KB. Falls back to the original file if the
 *   browser can't process it, so an upload is never blocked by resizing.
 */
export async function downscaleImage(file, maxEdge = 1280, quality = 0.7) {
  if (!file || !file.type || !file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();

    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    if (!blob) return file;

    const base = (file.name || 'photo').replace(/\.[^.]+$/, '');
    return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
