import { writtenScale } from "../logic/carView";
import { readImage, toWebp } from "./imageFile";

/**
 * Lee un plano elegido por el usuario: una imagen o la primera hoja de un PDF,
 * que se dibuja como imagen. De un PDF se sabe cuánto mide la hoja, y su texto
 * suele decir la escala ("1:11"): con eso ya está calibrado.
 */

/** Lado más largo de la imagen (px): en un auto de 4,5 m, 1,5 mm por píxel. */
const MAX_SIDE = 3000;

export interface PlanFile {
  /** Data URL. */
  data: string;
  width: number;
  height: number;
  /** Ancho de la hoja en mm, si es un PDF. */
  paperWidthMm: number | null;
  /** La N de "1:N", si el PDF la dice. */
  scale: number | null;
}

const PT_TO_MM = 25.4 / 72;

/** Los archivos de pdf.js que se piden por su nombre (ver vite.config.ts). */
const PDFJS = import.meta.env.DEV ? "/node_modules/pdfjs-dist/" : "/pdfjs/";
const pdfjsUrl = (dir: string) => new URL(`${PDFJS}${dir}/`, window.location.href).href;

export async function readPlanFile(file: File): Promise<PlanFile> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (isPdf) return readPdf(file);
  const canvas = await readImage(file, MAX_SIDE);
  return { data: toWebp(canvas), width: canvas.width, height: canvas.height, paperWidthMm: null, scale: null };
}

async function readPdf(file: File): Promise<PlanFile> {
  // Pesa: se trae recién cuando hace falta (viene con el programa, no de internet).
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // Sin esto, una hoja escaneada (fax, JBIG2, JPEG 2000) queda en blanco y sin avisar.
    wasmUrl: pdfjsUrl("wasm"),
    standardFontDataUrl: pdfjsUrl("standard_fonts"),
    cMapUrl: pdfjsUrl("cmaps"),
  });
  try {
    const page = await (await task.promise).getPage(1);
    const paper = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: MAX_SIDE / Math.max(paper.width, paper.height) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport, background: "#fff" }).promise;
    const text = (await page.getTextContent()).items.map((item) => ("str" in item ? item.str : "")).join("\n");
    return { data: toWebp(canvas), width: canvas.width, height: canvas.height, paperWidthMm: paper.width * PT_TO_MM, scale: writtenScale(text) };
  } finally {
    await task.destroy();
  }
}
