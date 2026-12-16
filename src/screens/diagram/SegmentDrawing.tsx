import { memo, useMemo } from "react";
import { curveD, pathLength, pieceD, pointAt, sampleCurve, strandsD, taperD, type PathPoint, type SegmentCurve } from "../../logic/diagramPath";
import { PIECE_MM, type SegmentEnd } from "./flowData";

/**
 * Un tramo del arnés como se ve en la mesa: con su grosor, negro si tiene termo
 * o con los cables trenzados a la vista si no, y en cada punta lo que lleva
 * (boot, molde o termo con adhesivo). Se dibuja relativo a su comienzo: si el
 * tramo solo se corre de lugar, `SegmentEdge` lo traslada y acá no se rehace nada.
 */

const MIN_WIDTH = 4;
/** Vueltas del trenzado: cada cuántas veces el diámetro (en el taller, ≈8; acá más juntas, para que se note). */
const PITCH = 5;
const MAX_STRANDS = 9;

/** Grosor en el dibujo; 0 si por el tramo todavía no pasa ningún cable. */
export const tubeWidth = (diameterMm: number, pxPerMm: number) => (diameterMm > 0 ? Math.max(MIN_WIDTH, diameterMm * pxPerMm) : 0);

export type Halo = "none" | "net" | "strong";

interface Props {
  curve: SegmentCurve;
  width: number;
  pxPerMm: number;
  covered: boolean;
  wireColors: string[];
  ends: [SegmentEnd, SegmentEnd];
  halo: Halo;
}

export const SegmentDrawing = memo(function SegmentDrawing({ curve, width, pxPerMm, covered, wireColors, ends, halo }: Props) {
  const d = useMemo(() => curveD(curve), [curve]);
  const path = useMemo(() => sampleCurve(curve), [curve]);
  return (
    <>
      <path className={`dg-halo${halo === "none" ? "" : ` dg-halo-${halo}`}`} d={d} strokeWidth={Math.max(width, 3) + 8} />
      {width === 0 ? <path className="dg-empty-segment" d={d} /> : covered ? <Tube d={d} width={width} /> : <Strands d={d} path={path} width={width} colors={wireColors} />}
      {/* Aunque todavía no pase ningún cable: es lo que se eligió para esa punta. */}
      {ends.map((end, i) => end.piece && <EndPieceShape key={i} path={path} fromEnd={i === 1} end={end} width={width} pxPerMm={pxPerMm} />)}
      {/* Lo que recibe el clic: nunca más fino que un dedo de mouse. */}
      <path className="react-flow__edge-interaction" d={d} fill="none" strokeOpacity={0} strokeWidth={Math.max(18, width + 6)} />
    </>
  );
});

/** Un tubo de termo: borde, cuerpo y brillo, uno encima del otro. */
function Tube({ d, width }: { d: string; width: number }) {
  return (
    <>
      <path className="dg-tube-line" d={d} strokeWidth={width + 1.5} />
      <path className="dg-tube-body" d={d} strokeWidth={width} />
      <path className="dg-tube-light" d={d} strokeWidth={width * 0.5} />
      <path className="dg-tube-shine" d={d} strokeWidth={width * 0.16} />
    </>
  );
}

/** Los cables trenzados de un tramo sin termo. */
const Strands = memo(function Strands({ d, path, width, colors }: { d: string; path: PathPoint[]; width: number; colors: string[] }) {
  // Con muchos cables, una muestra pareja: se ven los colores en su proporción.
  const count = Math.min(colors.length, MAX_STRANDS, Math.max(2, Math.round(width / 1.6)));
  const shown = Array.from({ length: count }, (_, i) => colors[Math.floor((i * colors.length) / count)]);
  const strand = count === 1 ? width : Math.max(1.7, Math.min(width * 0.56, (Math.PI * width) / count / 1.15));
  const lines = count === 1 ? [d] : strandsD(path, count, (width - strand) / 2, width * PITCH);
  return (
    <>
      {count > 2 && <path className="dg-tube-line" d={d} strokeWidth={width * 0.9} />}
      {/* El borde de todos los cables, en un solo trazo. */}
      <path className="dg-wire-line" d={lines.join("")} strokeWidth={strand + 1.3} />
      {lines.map((line, i) => (
        <path key={i} className="dg-wire" d={line} stroke={shown[i]} strokeWidth={strand} />
      ))}
    </>
  );
});

/** La pieza de una punta, siguiendo la curva desde el nodo. */
function EndPieceShape({ path, fromEnd, end, width, pxPerMm }: { path: PathPoint[]; fromEnd: boolean; end: SegmentEnd; width: number; pxPerMm: number }) {
  const length = pathLength(path);
  const size = end.bootTip ? end.bootTip.lengthMm * pxPerMm : Math.min(PIECE_MM[end.piece!] * pxPerMm, length * 0.4);
  const [from, to] = fromEnd ? [length, length - size] : [0, size];
  if (end.piece === "boot") {
    // La boca: en un conector, la de su parte de atrás; en un breakout, lo más grueso que llega.
    // Los tramos que salen juntos por la punta dibujan el mismo boot, uno encima del otro.
    const tip = Math.max((end.bootTip?.diameterMm ?? 0) * pxPerMm, width) + 4;
    const mouth = end.block ? Math.max(tip, end.backWidth + 4) : Math.max(end.widestMm * pxPerMm + 8, tip + 4);
    return (
      <>
        <path className="dg-boot" d={taperD(path, from, to, mouth, tip)} />
        <path className="dg-boot-light" d={taperD(path, from, to, mouth * 0.42, tip * 0.42)} />
      </>
    );
  }
  if (end.block && end.piece === "sleeve") {
    // El termo con adhesivo abraza la parte de atrás del conector y se contrae hasta el mazo.
    const tip = width + 4;
    const mouth = Math.max(tip, end.backWidth + 3);
    return (
      <g className="dg-sleeve">
        <path className="dg-boot" d={taperD(path, from, to, mouth, tip)} />
        <path className="dg-boot-light" d={taperD(path, from, to, mouth * 0.3, tip * 0.3)} />
      </g>
    );
  }
  const hub = pointAt(path, from);
  return (
    <g className={end.piece === "mold" ? "dg-mold" : "dg-sleeve"}>
      {/* El cuerpo de la unión, de donde salen las patas. */}
      {!end.block && <circle className="dg-piece-hub" cx={hub.x} cy={hub.y} r={Math.max(end.widestMm * pxPerMm, width) / 2 + 5} />}
      <Tube d={pieceD(path, Math.min(from, to), Math.max(from, to))} width={width + (end.piece === "mold" ? 8 : 4)} />
    </g>
  );
}
