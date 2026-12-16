// Espejo de los structs serde en src-tauri/src/model/plan.rs.

/** Plano de un auto visto desde arriba: una imagen y cuánto mide de verdad. */
export interface Plan {
  name: string;
  /** Clave de la imagen, que vive aparte en el archivo (platform/planImages.ts). */
  image: string;
  /** Lo que mide en el auto todo el ancho y el alto de la imagen (mm). */
  width_mm: number;
  height_mm: number;
}

/** Un plano de la biblioteca. Al elegirlo en un arnés, el plano se copia en el archivo del arnés. */
export interface CarPlan {
  id: number;
  plan: Plan;
}

/** Un punto del plano: mm desde su esquina de arriba a la izquierda. */
export type PlanPoint = [x: number, y: number];

/** El arnés sobre el plano del auto. */
export interface CarView {
  plan: Plan | null;
  /** Dónde puso el usuario cada nodo; los que no están siguen al anterior. */
  nodes: Record<string, PlanPoint>;
  /** Por dónde dobla cada tramo, desde su nodo A. */
  routes: Record<string, PlanPoint[]>;
}
