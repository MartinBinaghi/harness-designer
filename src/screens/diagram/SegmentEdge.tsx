import { memo, useMemo, useState, type ReactNode } from "react";
import { EdgeLabelRenderer, useInternalNode, useStore, type Edge, type EdgeProps, type InternalNode } from "@xyflow/react";
import { blockEnd, blockOut, bootEnd, bootOut, branchOut, drawnCurve, hubEnd, LEAD, minus, pathLength, plus, pointAt, roundedPath, segmentCurve, snapped, type DrawnPath, type PathEnd, type PathPoint, type Size, type XY } from "../../logic/diagramPath";
import { routeLength, spareLength, suggestedLength } from "../../logic/carView";
import { scaledEnds } from "../../logic/diagramScale";
import { PIECE_MM, PX_PER_MM, type HarnessNodeData, type SegmentEdgeData, type SegmentEnd, type SegmentOnCar } from "./flowData";
import { IssueDot } from "./IssueDot";
import { RouteHandles } from "./RouteHandles";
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

/** El tramo como curva entre sus dos puntas: dibujo libre y a escala. */
function useCurve(d: SegmentEdgeData, source: string, target: string, a: XY, b: XY): { start: XY; drawn: DrawnPath } {
  const ends = usePathEnds(d, source, target, a, b);
  // La curva depende de dónde está una punta respecto de la otra: al correr una
  // rama entera es la misma, y el dibujo se traslada sin rehacerse.
  const gap = minus(ends[1].at, ends[0].at);
  const key = [gap.x, gap.y, ...ends.flatMap((e) => [e.out.x, e.out.y, e.lead])].map(round).join();
  const drawn = useMemo(() => drawnCurve(segmentCurve(ends[0], ends[1])), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { start: ends[0].at, drawn };
}

export function SegmentEdge(props: EdgeProps<Edge<SegmentEdgeData>>) {
  return props.data!.car ? <CarSegment {...props} car={props.data!.car} /> : <CurvedSegment {...props} />;
}

function CurvedSegment({ source, target, sourceX, sourceY, targetX, targetY, data }: EdgeProps<Edge<SegmentEdgeData>>) {
  const { start, drawn } = useCurve(data!, source, target, { x: sourceX, y: sourceY }, { x: targetX, y: targetY });
  return <Segment data={data!} start={start} drawn={drawn} plan={null} />;
}

/** Redondeo de las esquinas de un recorrido en el plano (px). */
const BEND_RADIUS = 34;

/** El tramo en el plano del auto: de punta a punta, doblando por donde lo lleva el usuario. */
function CarSegment({ sourceX, sourceY, targetX, targetY, data, car }: EdgeProps<Edge<SegmentEdgeData>> & { car: SegmentOnCar }) {
  const d = data!;
  // Mientras se arrastra un doblez; al soltarlo se guarda en el proyecto.
  const [draft, setDraft] = useState<XY[] | null>(null);
  const start = { x: sourceX, y: sourceY };
  const corners = [start, ...(draft ?? car.route), { x: targetX, y: targetY }];
  const key = corners.map((p) => `${round(p.x - start.x)},${round(p.y - start.y)}`).join(" ");
  const drawn = useMemo(() => roundedPath(corners.map((p) => minus(p, start)), BEND_RADIUS), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const planMm = Math.round(routeLength(corners) / car.pxPerMm);
  const plan = useMemo(() => (car.placed ? { mm: planMm, spare: spareLength(d.lengthMm, planMm) } : null), [car.placed, planMm, d.lengthMm]);
  return (
    <>
      <Segment data={d} start={start} drawn={drawn} plan={plan} />
      {d.selected && (
        <EdgeLabelRenderer>
          <RouteHandles
            corners={corners}
            onDraft={setDraft}
            onCancel={() => setDraft(null)}
            onRoute={(route) => {
              setDraft(null);
              car.onRoute(route);
            }}
          />
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** Lo que mide el tramo en el plano del auto, y cuánto le sobra a su largo para llegar (negativo: le falta). */
type OnPlan = { mm: number; spare: number };

/** El dibujo y los textos de un tramo, en su lugar. */
function Segment({ data: d, start, drawn, plan }: { data: SegmentEdgeData; start: XY; drawn: DrawnPath; plan: OnPlan | null }) {
  const pxPerMm = d.scale ?? PX_PER_MM;
  const width = tubeWidth(d.diameterMm, pxPerMm);
  const dim = d.car && !d.car.placed ? "dg-not-placed" : undefined;
  return (
    <>
      <g className={dim} transform={`translate(${round(start.x)} ${round(start.y)})`}>
        <SegmentDrawing
          drawn={drawn}
          width={width}
          pxPerMm={pxPerMm}
          covered={d.covered}
          wireColors={d.wireColors}
          ends={d.ends}
          halo={d.selected || d.highlight === "wire" ? "strong" : plan && plan.spare < 0 ? "short" : d.highlight}
        />
      </g>
      <EdgeLabelRenderer>
        <div className={`dg-segment-labels${dim ? ` ${dim}` : ""}`} style={{ transform: `translate(${round(start.x)}px, ${round(start.y)}px)` }}>
          <SegmentLabels data={d} path={drawn.points} width={width} plan={plan} />
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

/** Largo (editable con doble clic) y diámetro, y los splices en su lugar; relativos al comienzo del tramo, como el dibujo. */
const SegmentLabels = memo(function SegmentLabels({ data: d, path, width, plan }: { data: SegmentEdgeData; path: PathPoint[]; width: number; plan: OnPlan | null }) {
  const [editing, setEditing] = useState(false);
  // Enter o perder el foco confirman; un largo no válido (vacío, 0) se descarta.
  function commitLength(text: string) {
    if (!editing) return;
    const mm = Number(text);
    if (mm > 0 && mm !== d.lengthMm) d.onLengthChange(mm);
    setEditing(false);
  }
  const length = pathLength(path);
  // En la punta que se aleja del principal: ahí el tramo va derecho y separado de los otros.
  // Pasando el boot o el termo con adhesivo del conector; en un breakout, más lejos: debajo del punto van sus notas.
  const far = d.ends[1].isTrunk ? 1 : 0;
  const { block, piece } = d.ends[far];
  const covered = block && piece ? PIECE_MM[piece] * (d.scale ?? PX_PER_MM) : 0;
  // En el plano del auto, en el medio: cada punta puede llegar desde cualquier lado.
  const before = d.car ? length / 2 : Math.min(block ? LEAD * 0.5 + covered : LEAD * 0.78, length / 2);
  const at = pointAt(path, far === 1 ? length - before : before);
  const start = far === 1 ? path[0] : path[path.length - 1];
  // Al lado del tubo, para no taparlo: del lado contrario al que viene la curva. Parado, encima de él.
  const flat = Math.abs(at.tangent.x) > 0.8;
  const side = start.y < at.y - 20 ? 1 : -1;
  // En el plano del auto, siempre al lado: en el medio del tramo elegido va el punto para doblarlo.
  const labelStyle = {
    transform:
      d.car && !flat
        ? `translate(0, -50%) translate(${at.x + width / 2 + 14}px, ${at.y}px)`
        : `translate(-50%, -50%) translate(${at.x}px, ${flat ? at.y + side * (width / 2 + (d.car ? 20 : 13)) : at.y}px)`,
  };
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
            title={plan ? `On the plan it measures ${plan.mm} mm, without ups and downs. Double-click to edit the length` : "Double-click to edit the length"}
          >
            <IssueDot issue={d.issue} />
            {d.label}
            {plan ? (
              <span className={plan.spare < 0 ? "dg-short" : "dg-muted"}> {plan.spare < 0 ? `${-plan.spare} mm short` : plan.spare > 0 ? `${plan.spare} mm spare` : "fits"}</span>
            ) : (
              d.diameter && <span className="dg-muted"> Ø{d.diameter}</span>
            )}
          </button>
          {d.selected && (
            <span className="dg-edge-actions">
              <EdgeAction onClick={d.onSplit} title="Split this segment in two with a breakout in the middle">+ breakout</EdgeAction>
              {plan && suggestedLength(plan.mm) !== d.lengthMm && (
                <EdgeAction onClick={() => d.onLengthChange(suggestedLength(plan.mm))} title="Use what it measures on the plan as its length. It's approximate: the plan doesn't see ups and downs.">
                  Use {suggestedLength(plan.mm)} mm
                </EdgeAction>
              )}
            </span>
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

/** Lo que se puede hacer con el tramo elegido, al lado de su largo. */
function EdgeAction({ onClick, title, children }: { onClick: () => void; title: string; children: ReactNode }) {
  return (
    // stopPropagation: el label vive en otra capa (portal), pero el click igual
    // sube por React hasta el segmento, que lo volvería a seleccionar.
    <button
      className="dg-edge-action"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={title}
    >
      {children}
    </button>
  );
}
