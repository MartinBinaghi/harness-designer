import { memo, useEffect } from "react";
import { Handle, Position, useStore, useUpdateNodeInternals, type Node as FlowNode, type NodeProps } from "@xyflow/react";
import type { Silhouette } from "../../logic/connectorSilhouette";
import { BLOCK_SIZE, POINT_SIZE } from "../../logic/diagramLayout";
import { blockOut } from "../../logic/diagramPath";
import type { HarnessNodeData } from "./flowData";
import { IssueDot } from "./IssueDot";
import { SegmentEdge } from "./SegmentEdge";

/** Cómo se dibuja cada nodo del diagrama (componente de React Flow); los tramos, en SegmentEdge. */

/** Handles invisibles en el centro: de ahí sale la cuenta de cada tramo (ver SegmentEdge). */
function CenterHandles() {
  // Tamaño cero: React Flow engancha la línea en el borde superior del handle
  // (Position.Top), así que con el tamaño por defecto (6 px) todas las líneas
  // terminaban 3 px por encima del centro del nodo.
  const style = {
    top: "50%",
    left: "50%",
    width: 0,
    height: 0,
    minWidth: 0,
    minHeight: 0,
    border: 0,
    opacity: 0,
    pointerEvents: "none" as const,
  };
  return (
    <>
      <Handle id="c-t" type="target" position={Position.Top} style={style} isConnectable={false} />
      <Handle id="c-s" type="source" position={Position.Top} style={style} isConnectable={false} />
    </>
  );
}

/** El "+" que aparece al pasar el mouse: arrastrarlo crea una rama nueva (ver onConnectEnd). */
const BranchHandle = ({ side = Position.Right }: { side?: Position }) => (
  <Handle id="branch" type="source" position={side} className="dg-branch-handle" title="Drag to add a branch" />
);

type Side = "left" | "right" | "top" | "bottom";

const sideOf = ({ x, y }: { x: number; y: number }): Side => (x < 0 ? "left" : x > 0 ? "right" : y < 0 ? "top" : "bottom");

/** Por qué lado de un bloque le llegan los cables: ahí va la parte de atrás del conector. Al día mientras se arrastra. */
function useBackSide(id: string, { facing, scaled }: HarnessNodeData): Side {
  return useStore((s) => {
    if (!facing) return "left";
    if (scaled) return sideOf(scaled.entry);
    const [here, there] = [s.nodeLookup.get(id), s.nodeLookup.get(facing)];
    if (!here || !there) return "left";
    const center = (n: typeof here) => {
      const size = n.data.silhouette ? BLOCK_SIZE : POINT_SIZE;
      return { x: n.internals.positionAbsolute.x + size.width / 2, y: n.internals.positionAbsolute.y + size.height / 2 };
    };
    const [a, b] = [center(here), center(there)];
    return sideOf(blockOut({ x: b.x - a.x, y: b.y - a.y }, { w: BLOCK_SIZE.width, h: BLOCK_SIZE.height }));
  });
}

const TURN: Record<Side, string> = { left: "", right: "scale(-1 1)", top: "rotate(90)", bottom: "rotate(-90)" };

/** La pieza, con su parte de atrás en el borde del bloque donde termina el tramo. */
const SilhouetteDrawing = memo(function SilhouetteDrawing({ silhouette, pxPerMm, side }: { silhouette: Silhouette; pxPerMm: number; side: Side }) {
  const parts = silhouette.parts.map((part, i) => <path key={i} className={`cs-${part.tone}`} d={part.d} />);
  return (
    <svg className={`dg-silhouette cs-${silhouette.material}`} aria-hidden>
      <g transform={`${TURN[side]} scale(${pxPerMm})`}>
        <g className="dg-silhouette-halo">{parts}</g>
        {parts}
      </g>
    </svg>
  );
});

const GENDER: Record<string, string> = { M: "Male", F: "Female" };

/** Un conector o una masa: la pieza vista desde arriba y, al lado, su nombre y lo que haga falta saber. */
function Block({ id, d, silhouette }: { id: string; d: HarnessNodeData; silhouette: Silhouette }) {
  const side = useBackSide(id, d);
  const scale = d.silhouettePxPerMm;
  const upright = side === "top" || side === "bottom";
  const clear = (upright ? BLOCK_SIZE.width / 2 + (silhouette.width * scale) / 2 : silhouette.length * scale) + 10;
  // El "+" va a continuación del nombre, y React Flow solo vuelve a medir dónde está
  // si cambia el tamaño de la caja, que acá es fijo.
  const measure = useUpdateNodeInternals();
  useEffect(() => measure(id), [measure, id, side, clear, d.title, d.subtitle, d.gender, d.issue, d.matesWith]);
  return (
    <div className={`dg-block dg-back-${side}${d.missing ? " dg-missing" : ""}${d.selected ? " dg-selected" : ""}`} style={BLOCK_SIZE}>
      <CenterHandles />
      <SilhouetteDrawing silhouette={silhouette} pxPerMm={scale} side={side} />
      <div className="dg-block-text" style={side === "right" ? { right: clear } : { left: clear }}>
        <div className="dg-block-head">
          {/* El nombre es lo que se lee en la mesa; el ID va debajo (Martin). */}
          <span className={d.subtitle ? "dg-title" : "dg-id"}>{d.subtitle || d.title}</span>
          {d.gender && (
            <span className={`dg-gender dg-gender-${d.gender}`} title={GENDER[d.gender] ?? "Gender unknown (no ConnectorDef in library)"}>
              {d.gender}
            </span>
          )}
          <IssueDot issue={d.issue} />
          <BranchHandle side={side === "right" ? Position.Left : Position.Right} />
        </div>
        <div className="dg-block-facts">
          {d.subtitle && <span className="dg-name-id">{d.title}</span>}
          {d.isMain && <span>main</span>}
          {d.pending && <span className="dg-fact-pending">pending</span>}
          {d.missing && <span>{d.missing}</span>}
        </div>
        {d.matesWith && <div className="dg-mates">{d.matesWith}</div>}
        {d.distanceLabel && <div className="dg-distance">{d.distanceLabel}</div>}
        {d.notes.length > 0 && (
          <div className="dg-tags">
            {d.notes.map((n) => (
              <span key={n} className="dg-tag">{n}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Un breakout o un punto: un círculo chico con sus notas debajo. */
function Point({ d }: { d: HarnessNodeData }) {
  return (
    <div className={`dg-point${d.selected ? " dg-selected" : ""}`}>
      <CenterHandles />
      <BranchHandle />
      <div className="dg-point-labels">
        {d.number !== null && <div className="dg-point-number" title={`Breakout ${d.number}`}>{d.number}</div>}
        {d.notes.map((n) => (
          <div key={n}>{n}</div>
        ))}
        {d.distanceLabel && <div className="dg-distance">{d.distanceLabel}</div>}
        {d.issue && (
          <div>
            <IssueDot issue={d.issue} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Mientras se arrastra solo cambia su lugar, que lo pone React Flow: se redibuja si cambia lo que muestra. */
const HarnessNode = memo(
  function HarnessNode({ id, data: d }: NodeProps<FlowNode<HarnessNodeData>>) {
    return d.silhouette ? <Block id={id} d={d} silhouette={d.silhouette} /> : <Point d={d} />;
  },
  (before, after) => before.data === after.data,
);

export const nodeTypes = { harness: HarnessNode };
export const edgeTypes = { segment: SegmentEdge };
