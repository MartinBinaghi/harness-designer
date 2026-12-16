/**
 * Imágenes elegidas por el usuario (PNG, JPG…): se achican y se pasan a WebP
 * para guardarlas dentro de un archivo del programa sin que pesen de más.
 */

/** La imagen, achicada a `maxSide` px de lado si hace falta. */
export async function readImage(file: File, maxSide: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Can't process the image");
  // Fondo blanco: un PNG con transparencia no queda negro al pasar a WebP con pérdida.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** Como data URL. */
export const toWebp = (canvas: HTMLCanvasElement) => canvas.toDataURL("image/webp", 0.9);

/** Una foto de conector: 800 px alcanzan para leer los números de las vías. */
export const readImageAsDataUrl = async (file: File) => toWebp(await readImage(file, 800));
