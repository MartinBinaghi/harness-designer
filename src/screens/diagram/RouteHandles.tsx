import { useRef } from "react";
import { useReactFlow } from "@xyflow/react";
import type { XY } from "../../logic/diagramPath";

/**
 * Por dónde dobla un tramo elegido, en el plano del auto: un punto en cada
 * doblez, para moverlo (doble clic: lo saca), y uno más tenue en el medio de
 * cada pedazo, que al arrastrarlo agrega un doblez ahí.
 */
export function RouteHandles({ corners, onDraft, onCancel, onRoute }: {
  /** El tramo de punta a punta, con sus dobleces. */
  corners: XY[];
  /** Mientras se arrastra. */
  onDraft: (route: XY[]) => void;
  /** El arrastre se cortó: queda como estaba. */
  onCancel: () => void;
  onRoute: (route: XY[]) => void;
}) {
  const { screenToFlowPosition } = useReactFlow();
  const route = corners.slice(1, -1);
  const drag = useRef<{ route: XY[]; index: number; moved: boolean } | null>(null);

  const handle = (key: string, at: XY, start: () => { route: XY[]; index: number }, bend?: number) => (
    <div
      key={key}
      className={`dg-bend nodrag nopan${bend === undefined ? " dg-bend-new" : ""}`}
      style={{ transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)` }}
      title={bend === undefined ? "Drag to bend the segment here" : "Drag to move the bend; double-click to remove it"}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { ...start(), moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const to = screenToFlowPosition({ x: e.clientX, y: e.clientY }, { snapToGrid: false });
        d.route = d.route.map((p, i) => (i === d.index ? to : p));
        d.moved = true;
        onDraft(d.route);
      }}
      onPointerUp={() => {
        if (drag.current?.moved) onRoute(drag.current.route);
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
        onCancel();
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (bend !== undefined) onRoute(route.filter((_, i) => i !== bend));
      }}
    />
  );
  // La clave de cada punto es su lugar en la lista: al agregar un doblez, el punto tenue que se arrastra sigue siendo el mismo elemento hasta soltarlo.
  return (
    <>
      {corners.slice(1).map((b, i) => {
        const a = corners[i];
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        return handle(`new${i}`, middle, () => ({ route: [...route.slice(0, i), middle, ...route.slice(i)], index: i }));
      })}
      {route.map((p, i) => handle(`bend${i}`, p, () => ({ route, index: i }), i))}
    </>
  );
}
