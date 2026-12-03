/** Longest side of a picture put on a page (px): sharp in print, light in the document. */
const MAX_SIDE = 1600;

/**
 * "Obrazek": a picture from the phone, turned the way the camera held it and made smaller when it
 * is big, as a data URL (PNG when it may be see-through, else JPEG) with its width / height.
 */
export async function loadInsertImage(file: File): Promise<{ src: string; aspect: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * k));
    canvas.height = Math.max(1, Math.round(bmp.height * k));
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const clear = /png|webp|gif/.test(file.type);
    const src = clear ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88);
    canvas.width = 0;
    return { src, aspect: bmp.width / bmp.height };
  } finally {
    bmp.close();
  }
}
