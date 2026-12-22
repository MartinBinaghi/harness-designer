import { useEffect, useRef } from "react";
import { useNodesInitialized, useReactFlow, useStore, type FitViewOptions } from "@xyflow/react";

/**
 * Encuadra el dibujo al abrirlo, con todas las piezas ya medidas (el `fitView` de
 * React Flow encuadra apenas se mide la primera, y el diagrama abría con el zoom
 * al máximo sobre un solo conector). Si cambia el tamaño del lugar (se maximiza,
 * se abre un panel) lo encuadra de nuevo, pero solo si nadie movió la vista ni
 * movió o agregó nada desde entonces: mientras se arma el arnés, la vista no se mueve sola.
 */
export function FitOnOpen({ options }: { options?: FitViewOptions }) {
  const flow = useReactFlow();
  const measured = useNodesInitialized();
  const size = useStore((s) => `${s.width}x${s.height}`);
  const height = useStore((s) => s.height);
  const fitted = useRef<string | null>(null);
  const state = () => JSON.stringify([flow.getViewport(), flow.getNodes().map((n) => n.position)]);
  // El tamaño con el que se encuadró. React Flow vuelve a medir las piezas al
  // editar (`measured` va y viene): eso solo no es motivo para mover la vista.
  const fittedSize = useRef<string | null>(null);
  const ready = measured && !size.startsWith("0x");
  useEffect(() => {
    if (!ready || size === fittedSize.current || (fittedSize.current !== null && fitted.current !== state())) return;
    fittedSize.current = size;
    const [first, ...others] = flow.getNodes();
    // El primer nodo de un arnés nuevo, a la izquierda: el arnés crece hacia la derecha.
    const fit = first && others.length === 0 ? flow.setViewport({ x: 160 - first.position.x, y: height / 2 - first.position.y - (first.measured?.height ?? 0) / 2, zoom: 1 }) : flow.fitView(options);
    void fit.then(() => (fitted.current = state()));
  }, [ready, size]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
