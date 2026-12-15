import { memo } from "react";
import { Handle, Position, type Node as FlowNode, type NodeProps } from "@xyflow/react";
import type { HarnessNodeData } from "./flowData";
import { IssueDot } from "./IssueDot";
import { SegmentEdge } from "./SegmentEdge";

/** Cómo se dibuja cada nodo del diagrama (componente de React Flow); los tramos, en SegmentEdge. */

/**
 * Handles invisibles en el centro (los segmentos van de centro a centro y el
 * bloque tapa el tramo interior) + un "+" que aparece al pasar el mouse:
 * arrastrarlo crea una rama nueva (ver onConnectEnd).
 */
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
      <Handle id="branch" type="source" position={Position.Right} className="dg-branch-handle" title="Drag to add a branch" />
    </>
  );
}

/** Mientras se arrastra solo cambia su lugar, que lo pone React Flow: se redibuja si cambia lo que muestra. */
const HarnessNode = memo(function HarnessNode({ data: d }: NodeProps<FlowNode<HarnessNodeData>>) {
  if (d.variant === "point") {
    return (
      <div className={`dg-point${d.selected ? " dg-selected" : ""}`}>
        <CenterHandles />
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
  return (
    <div
      className={`dg-block${d.variant === "ground" ? " dg-ground" : ""}${d.pending ? " dg-pending" : ""}${d.missing ? " dg-missing" : ""}${d.selected ? " dg-selected" : ""}`}
    >
      <CenterHandles />
      <div className="dg-block-head">
        {d.variant === "ground" && <GroundSymbol />}
        {/* El nombre es lo que se lee en la mesa; el ID va debajo (Martin). */}
        <span className={d.subtitle ? "dg-title" : "dg-id"}>{d.subtitle || d.title}</span>
        {d.gender && (
          <span className={`dg-gender dg-gender-${d.gender}`} title={d.gender === "M" ? "Male" : d.gender === "F" ? "Female" : "Gender unknown (no ConnectorDef in library)"}>
            {d.gender}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <IssueDot issue={d.issue} />
      </div>
      {d.subtitle && <div className="dg-name dg-name-id">{d.title}</div>}
      {d.distanceLabel && <div className="dg-distance">{d.distanceLabel}</div>}
      {(d.pending || d.missing || d.isMain || d.notes.length > 0) && (
        <div className="dg-tags">
          {d.missing && <span className="dg-tag">{d.missing}</span>}
          {d.isMain && <span className="dg-tag">main</span>}
          {d.pending && <span className="dg-tag dg-tag-warning">pending</span>}
          {d.notes.map((n) => (
            <span key={n} className="dg-tag">{n}</span>
          ))}
        </div>
      )}
    </div>
  );
}, (before, after) => before.data === after.data);

function GroundSymbol() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.3" aria-hidden>
      <line x1="6" y1="0" x2="6" y2="5" />
      <line x1="1" y1="5" x2="11" y2="5" />
      <line x1="3" y1="8" x2="9" y2="8" />
      <line x1="5" y1="11" x2="7" y2="11" />
    </svg>
  );
}

export const nodeTypes = { harness: HarnessNode };
export const edgeTypes = { segment: SegmentEdge };
