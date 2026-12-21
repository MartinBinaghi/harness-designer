import { memo, useMemo, useState } from "react";
import { EdgeLabelRenderer, useInternalNode, useStore, type Edge, type EdgeProps, type InternalNode } from "@xyflow/react";
import { blockEnd, blockOut, bootEnd, bootOut, branchOut, hubEnd, LEAD, minus, pathLength, plus, pointAt, sampleCurve, segmentCurve, snapped, type PathEnd, type Size, type XY } from "../../logic/diagramPath";
import { scaledEnds } from "../../logic/diagramScale";
import { PIECE_MM, PX_PER_MM, type HarnessNodeData, type SegmentEdgeData, type SegmentEnd } from "./flowData";
import { IssueDot } from "./IssueDot";
import { SegmentDrawing, tubeWidth } from "./SegmentDrawing";

/** Un tramo del diagrama: dónde va (según sus nodos), su dibujo (SegmentDrawing) y su largo y splices encima. */

const sizeOf = (n: InternalNode | undefined): Size => ({ w: n?.measured.width ?? 0, h: n?.measured.height ?? 0 });
const centerOf = (n: InternalNode): XY => plus(n.internals.positionAbsolute, { x: (n.measured.width ?? 0) / 2, y: (n.measured.height ?? 0) / 2 });

/** La punta de un tramo en el dibujo libre. */
function freeEnd(end: SegmentEnd, node: InternalNode | undefined, parent: InternalNode | undefined, bootTargets: XY[], at: XY, other: XY): PathEnd {
  // Todos los cables de un conector salen por atrás, vayan a donde vayan.
  if (end.block) return blockEnd(at, sizeOf(node), blockOut(minus(parent ? centerOf(parent) : other, at), sizeOf(node)));
  const toward = minus(other, at);
  const trunk = snapped(parent ? minus(at, centerOf(parent)) : toward);
  if (end.bootTip) return bootEnd(at, bootOut(bootTargets.map((t) => minus(t, at)), trunk), end.bootTip.lengthMm * PX_PER_MM);
  return hubEnd(at, end.isTrunk ? { x: -trunk.x, y: -trunk.y } : branchOut(toward, trunk), end.isTrunk);
}

/** A dónde van los tramos que comparten el boot de un breakout (sus centros), al día mientras se arrastra. */
function useBootTargets(end: SegmentEnd): XY[] {
  // Como texto: así el tramo se redibuja solo si alguno se movió.
  const centers = useStore((s) => {
    if (!end.bootTip) return "[]";
    return JSON.stringify(end.bootTip.nodeIds.flatMap((id) => s.nodeLookup.get(String(id)) ?? []).map(centerOf));
  });
  return useMemo(() => JSON.parse(centers) as XY[], [centers]);
}

/** Las dos puntas, en el dibujo libre o a escala (donde ya las decidió `scaledLayout`). */
function usePathEnds(d: SegmentEdgeData, source: string, target: string, a: XY, b: XY): [PathEnd, PathEnd] {
  const nodes = [useInternalNode(source), useInternalNode(target)];
  const parents = [useInternalNode(d.ends[0].parentId ?? ""), useInternalNode(d.ends[1].parentId ?? "")];
  const bootTargets = [useBootTargets(d.ends[0]), useBootTargets(d.ends[1])];
  const centers = [a, b];
  // La punta que se aleja del principal: su nodo guarda las direcciones de este tramo a escala.
  const far = d.ends[1].isTrunk ? 1 : 0;
  const scaled = (nodes[far]?.data as HarnessNodeData | undefined)?.scaled;
  const { scale } = d;
  if (scale !== null && scaled) {
    const end = (i: number) => ({ center: centers[i], block: d.ends[i].block ? sizeOf(nodes[i]) : null, boot: d.ends[i].bootTip && d.ends[i].bootTip.lengthMm * scale });
    const [near, away] = scaledEnds(end(1 - far), end(far), scaled);
    return far === 1 ? [near, away] : [away, near];
  }
  const free = (i: number) => freeEnd(d.ends[i], nodes[i], parents[i], bootTargets[i], centers[i], centers[1 - i]);
  return [free(0), free(1)];
}

const round = (value: number) => Math.round(value * 20) / 20;

export function SegmentEdge({ source, target, sourceX, sourceY, targetX, targetY, data }: EdgeProps<Edge<SegmentEdgeData>>) {
  const d = data!;
  const ends = usePathEnds(d, source, target, { x: sourceX, y: sourceY }, { x: targetX, y: targetY });
  // La curva depende de dónde está una punta respecto de la otra: al correr una
  // rama entera es la misma, y el dibujo se traslada sin rehacerse.
  const gap = minus(ends[1].at, ends[0].at);
  const key = [gap.x, gap.y, ...ends.flatMap((e) => [e.out.x, e.out.y, e.lead])].map(round).join();
  const curve = useMemo(() => segmentCurve(ends[0], ends[1]), [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const pxPerMm = d.scale ?? PX_PER_MM;
  const width = tubeWidth(d.diameterMm, pxPerMm);
  const start = ends[0].at;
  return (
    <>
      <g transform={`translate(${round(start.x)} ${round(start.y)})`}>
        <SegmentDrawing
          curve={curve}
          width={width}
          pxPerMm={pxPerMm}
          covered={d.covered}
          wireColors={d.wireColors}
          ends={d.ends}
          halo={d.selected || d.highlight === "wire" ? "strong" : d.highlight}
        />
      </g>
      <EdgeLabelRenderer>
        <div className="dg-segment-labels" style={{ transform: `translate(${round(start.x)}px, ${round(start.y)}px)` }}>
          <SegmentLabels data={d} curve={curve} width={width} />
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

/** Largo (editable con doble clic) y diámetro, y los splices en su lugar; relativos al comienzo del tramo, como el dibujo. */
const SegmentLabels = memo(function SegmentLabels({ data: d, curve, width }: { data: SegmentEdgeData; curve: ReturnType<typeof segmentCurve>; width: number }) {
  const [editing, setEditing] = useState(false);
  // Enter o perder el foco confirman; un largo no válido (vacío, 0) se descarta.
  function commitLength(text: string) {
    if (!editing) return;
    const mm = Number(text);
    if (mm > 0 && mm !== d.lengthMm) d.onLengthChange(mm);
    setEditing(false);
  }
  const path = useMemo(() => sampleCurve(curve), [curve]);
  const length = pathLength(path);
  // En la punta que se aleja del principal: ahí el tramo va derecho y separado de los otros.
  // Pasando el boot o el termo con adhesivo del conector; en un breakout, más lejos: debajo del punto van sus notas.
  const far = d.ends[1].isTrunk ? 1 : 0;
  const { block, piece } = d.ends[far];
  const covered = block && piece ? PIECE_MM[piece] * (d.scale ?? PX_PER_MM) : 0;
  const before = Math.min(block ? LEAD * 0.5 + covered : LEAD * 0.78, length / 2);
  const at = pointAt(path, far === 1 ? length - before : before);
  const start = far === 1 ? path[0] : path[path.length - 1];
  // Al lado del tubo, para no taparlo: del lado contrario al que viene la curva. Parado, encima de él.
  const flat = Math.abs(at.tangent.x) > 0.8;
  const side = start.y < at.y - 20 ? 1 : -1;
  const labelStyle = { transform: `translate(-50%, -50%) translate(${at.x}px, ${flat ? at.y + side * (width / 2 + 13) : at.y}px)` };
  return (
    <>
      {editing ? (
        <input
          className="dg-edge-input nodrag nopan"
          style={labelStyle}
          type="number"
          min={1}
          defaultValue={d.lengthMm}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => commitLength(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitLength(e.currentTarget.value);
            if (e.key === "Escape") setEditing(false);
            e.stopPropagation();
          }}
          aria-label="Segment length (mm)"
        />
      ) : (
        <div className="dg-edge-label-group nodrag nopan" style={labelStyle}>
          <button
            className={`dg-edge-label${d.selected ? " dg-edge-label-selected" : ""}`}
            onClick={d.onSelect}
            onDoubleClick={() => setEditing(true)}
            title="Double-click to edit the length"
          >
            <IssueDot issue={d.issue} />
            {d.label}
            {d.diameter && <span className="dg-muted"> Ø{d.diameter}</span>}
          </button>
          {d.selected && (
            // stopPropagation: el label vive en otra capa (portal), pero el click igual
            // sube por React hasta el segmento, que lo volvería a seleccionar.
            <button
              className="dg-edge-action"
              onClick={(e) => {
                e.stopPropagation();
                d.onSplit();
              }}
              title="Split this segment in two with a breakout in the middle"
            >
              + breakout
            </button>
          )}
        </div>
      )}
      {d.markers.map((m) => {
        const p = pointAt(path, length * m.t);
        return (
          <div key={m.label} className="dg-marker" style={{ transform: `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)` }}>
            <span className="dg-marker-dot" />
            <span className="dg-marker-label" style={{ top: width / 2 + 8 }}>{m.label}</span>
          </div>
        );
      })}
    </>
  );
});
