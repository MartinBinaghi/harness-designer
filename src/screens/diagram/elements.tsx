import { memo, useEffect, type CSSProperties } from "react";
import { Handle, Position, useStore, useUpdateNodeInternals, type InternalNode, type Node as FlowNode, type NodeProps } from "@xyflow/react";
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

/** El centro de un nodo, al día mientras se arrastra. */
function centerOf(n: InternalNode) {
  const size = n.data.silhouette ? BLOCK_SIZE : POINT_SIZE;
  return { x: n.internals.positionAbsolute.x + size.width / 2, y: n.internals.positionAbsolute.y + size.height / 2 };
}

const sideOf = ({ x, y }: { x: number; y: number }): Side => (x < 0 ? "left" : x > 0 ? "right" : y < 0 ? "top" : "bottom");

/** Por qué lado de un bloque le llegan los cables: ahí va la parte de atrás del conector. Al día mientras se arrastra. */
function useBackSide(id: string, { facing, scaled }: HarnessNodeData): Side {
  return useStore((s) => {
    if (!facing) return "left";
    if (scaled) return sideOf(scaled.entry);
    const [here, there] = [s.nodeLookup.get(id), s.nodeLookup.get(facing)];
    if (!here || !there) return "left";
    const [a, b] = [centerOf(here), centerOf(there)];
    return sideOf(blockOut({ x: b.x - a.x, y: b.y - a.y }, { w: BLOCK_SIZE.width, h: BLOCK_SIZE.height }));
  });
}

/** En el plano del auto: para dónde apunta el conector (grados; 0 = a la derecha), con sus cables llegándole por atrás. */
function useTilt(id: string, { facing, car }: HarnessNodeData): number {
  return useStore((s) => {
    const [here, there] = [s.nodeLookup.get(id), s.nodeLookup.get(facing)];
    if (!car || !here || (!car.toward && !there)) return 0;
    const a = centerOf(here);
    const b = car.toward ?? centerOf(there!);
    return Math.round((Math.atan2(a.y - b.y, a.x - b.x) * 180) / Math.PI);
  });
}

const TURN: Record<Side, string> = { left: "", right: "scale(-1 1)", top: "rotate(90)", bottom: "rotate(-90)" };

/** La pieza, con su parte de atrás en el borde del bloque donde termina el tramo (en el plano del auto, en el medio). */
const SilhouetteDrawing = memo(function SilhouetteDrawing({ silhouette, pxPerMm, turn }: { silhouette: Silhouette; pxPerMm: number; turn: string }) {
  const parts = silhouette.parts.map((part, i) => <path key={i} className={`cs-${part.tone}`} d={part.d} />);
  return (
    <svg className={`dg-silhouette cs-${silhouette.material}`} aria-hidden>
      <g transform={`${turn} scale(${pxPerMm})`}>
        <g className="dg-silhouette-halo">{parts}</g>
        {parts}
      </g>
    </svg>
  );
});

interface Pose {
  /** Dónde queda la parte de atrás de la pieza en el bloque, y cómo se gira desde ahí. */
  back: Side | "center";
  turn: string;
  /** El texto, al lado de la pieza: a su izquierda si apunta para ese lado. */
  textOnLeft: boolean;
  text: CSSProperties;
}

/** Cómo se acomoda un bloque: mirando al lado por donde le llegan los cables o, en el plano del auto, a cualquier ángulo. */
function usePose(id: string, d: HarnessNodeData, silhouette: Silhouette): Pose {
  const side = useBackSide(id, d);
  const tilt = useTilt(id, d);
  const [length, width] = [silhouette.length * d.silhouettePxPerMm, silhouette.width * d.silhouettePxPerMm];
  if (d.car) {
    const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
    const beside = BLOCK_SIZE.width / 2 + Math.abs(cos) * length + (Math.abs(sin) * width) / 2 + 10;
    const top = BLOCK_SIZE.height / 2 + (sin * length) / 2;
    const textOnLeft = cos < -0.2;
    return { back: "center", turn: `rotate(${tilt})`, textOnLeft, text: textOnLeft ? { top, right: beside } : { top, left: beside } };
  }
  const beside = (side === "top" || side === "bottom" ? BLOCK_SIZE.width / 2 + width / 2 : length) + 10;
  const textOnLeft = side === "right";
  return { back: side, turn: TURN[side], textOnLeft, text: textOnLeft ? { right: beside } : { left: beside } };
}

const GENDER: Record<string, string> = { M: "Male", F: "Female" };

/** Un conector o una masa: la pieza vista desde arriba y, al lado, su nombre y lo que haga falta saber. */
function Block({ id, d, silhouette }: { id: string; d: HarnessNodeData; silhouette: Silhouette }) {
  const { back, turn, textOnLeft, text } = usePose(id, d, silhouette);
  // El "+" va a continuación del nombre, y React Flow solo vuelve a medir dónde está
  // si cambia el tamaño de la caja, que acá es fijo.
  const measure = useUpdateNodeInternals();
  useEffect(() => measure(id), [measure, id, back, turn, text.left, text.right, d.title, d.subtitle, d.gender, d.issue]);
  return (
    <div className={`dg-block dg-back-${back}${textOnLeft ? " dg-text-left" : ""}${d.missing ? " dg-missing" : ""}${d.selected ? " dg-selected" : ""}${d.car && !d.car.placed ? " dg-not-placed" : ""}`} style={BLOCK_SIZE}>
      <CenterHandles />
      <SilhouetteDrawing silhouette={silhouette} pxPerMm={d.silhouettePxPerMm} turn={turn} />
      <div className="dg-block-text" style={text}>
        <div className="dg-block-head">
          {/* El nombre es lo que se lee en la mesa; el ID va debajo (Martin). */}
          <span className={d.subtitle ? "dg-title" : "dg-id"}>{d.subtitle || d.title}</span>
          {d.gender && (
            <span className={`dg-gender dg-gender-${d.gender}`} title={GENDER[d.gender] ?? "Gender unknown (no ConnectorDef in library)"}>
              {d.gender}
            </span>
          )}
          <IssueDot issue={d.issue} />
          <BranchHandle side={textOnLeft ? Position.Left : Position.Right} />
        </div>
        <div className="dg-block-facts">
          {d.subtitle && <span className="dg-name-id">{d.title}</span>}
          {d.isMain && <span>main</span>}
          {d.pending && <span className="dg-fact-pending">pending</span>}
          {d.missing && <span>{d.missing}</span>}
        </div>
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
    <div className={`dg-point${d.selected ? " dg-selected" : ""}${d.car && !d.car.placed ? " dg-not-placed" : ""}`}>
      <CenterHandles />
      <BranchHandle />
      <div className="dg-point-labels">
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
