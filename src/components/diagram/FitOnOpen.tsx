import { useEffect, useRef } from "react";
import { useNodesInitialized, useReactFlow } from "@xyflow/react";
import { DIAGRAM_FIT } from "./flowData";

/**
 * Encuadra el diagrama al abrirlo, una vez, con todas las piezas ya medidas. El
 * `fitView` de React Flow no sirve acá: encuadra apenas se mide la primera, y el
 * diagrama abría con el zoom al máximo sobre un solo conector.
 */
export function FitOnOpen() {
  const flow = useReactFlow();
  const measured = useNodesInitialized();
  const done = useRef(false);
  useEffect(() => {
    if (!measured || done.current) return;
    done.current = true;
    void flow.fitView(DIAGRAM_FIT);
  }, [flow, measured]);
  return null;
}
