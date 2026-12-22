/**
 * Formato de los datos de la carga eléctrica en la pantalla. Las
 * reglas (qué corriente lleva cada cable, la caída de tensión, los chequeos)
 * viven en el núcleo (`calc/electrical.rs`); acá solo se muestra lo que llega.
 */

export const formatAmps = (a: number | null): string => (a === null ? "—" : `${a.toFixed(1)} A`);

export const formatVolts = (v: number | null): string => (v === null ? "—" : `${v.toFixed(2)} V`);
