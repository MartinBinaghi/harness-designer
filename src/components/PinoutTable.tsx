import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { ConnectorInstance, ProjectData } from "../model/project";
import { partLabel, partNumberBeside, type Library } from "../model/library";
import type { PinDestinations } from "../model/calc";
import { matesWith, paginatePinout, pinoutRows, pinoutViewMm, type PinRow } from "../logic/sheets";
import { connectorFace } from "../logic/connectorFace";
import { connectorName } from "../logic/names";
import { usedCavities } from "../logic/projectEdit";
import { useConnectorImage } from "../platform/connectorImages";
import { ConnectorFaceView, MIL } from "./ConnectorFaceView";

/**
 * Tabla de la hoja de pinout (Print), partida en hojas: un bloque por
 * conector, con los altos medidos en pantalla (`usePinoutHeights`).
 */

const GENDER_ES = { male: "macho", female: "hembra" } as const;

/**
 * Medidas de la hoja impresa (medidas en un PDF de Martin, A4 apaisada): del
 * alto del papel se van los márgenes (10 mm arriba y abajo), el encabezado de
 * la tabla que se repite en cada hoja (7,4 mm) y 1,6 mm de resguardo; en la
 * primera hoja, además, el título (12,7 mm con su raya y el espacio debajo,
 * medido en el PDF del chasis del 2026-12-17: con 9 el primer tramo no entraba
 * y la primera hoja salía en blanco); antes de un conector que no es el
 * primero, el espacio que lo separa.
 */
const PAGE_LOSS_MM = 29;
const TITLE_MM = 13;
const GAP_MM = 3.5;
/** Un renglón de una línea, hasta que se mide. */
const ROW_MM = 5.15;

const COLUMNS = (
  <colgroup>
    <col style={{ width: "15%" }} /><col style={{ width: "5%" }} /><col style={{ width: "20%" }} /><col style={{ width: "28%" }} />
    <col style={{ width: "14%" }} /><col style={{ width: "18%" }} />
  </colgroup>
);

/** Altos medidos de un conector, en mm (ver `PinoutBlock`). */
interface BlockHeights {
  rowMm: number[];
  minMm: number;
  notesMm: number;
}

/**
 * Mide los bloques de la tabla escondida (`pinout-measure`): tiene el ancho y
 * la letra de la impresa, así que dice cuánto ocupa cada renglón aunque
 * "Termina en" lleve varias líneas, y cada dibujo con sus notas. Antes se calculaba contando letras, se quedaba corto
 * y un conector caía solo en una hoja (Martin, 2026-12-15).
 */
function usePinoutHeights() {
  const ref = useRef<HTMLTableElement>(null);
  const [heights, setHeights] = useState<BlockHeights[]>([]);
  useLayoutEffect(() => {
    const table = ref.current;
    if (!table) return;
    const measure = () => {
      if (table.offsetWidth === 0) return; // pestaña oculta o imprimiendo: vale lo último medido
      // Con la pantalla escalada (125 %, 150 %) cada renglón se redondea a píxeles de la pantalla
      // y mide hasta uno de menos que impreso (4,86 mm a 150 % contra 4,945 en el PDF; medido el
      // 2026-12-17: 31 renglones de menos sumaban 2,5 mm y la primera hoja salía en blanco). Se
      // cuenta ese píxel; sin escalado, la pantalla mide lo mismo que el papel.
      const snap = window.devicePixelRatio > 1 ? 1 / window.devicePixelRatio : 0;
      const mm = (el: Element) => ((el.getBoundingClientRect().height + snap) * 25.4) / 96;
      const next = [...table.tBodies].map((body) => {
        const [whole, notes, ...rows] = [...body.rows].map(mm);
        return { rowMm: rows, minMm: whole, notesMm: notes };
      });
      setHeights((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure); // al mostrarse la pestaña o cargar la letra
    observer.observe(table);
    return () => observer.disconnect();
  });
  return { ref, heights };
}

export function PinoutTable({ project, library, destinationOf, paperMm, ...props }: {
  project: ProjectData;
  library: Library;
  connectors: ConnectorInstance[];
  destinationOf: (cavityId: number) => PinDestinations | undefined;
  /** Alto del papel, en la orientación elegida. */
  paperMm: number;
}) {
  const { ref, heights } = usePinoutHeights();
  // Primero los grandes y después los chicos, cada grupo en el orden del proyecto (Martin, 2026-12-17).
  const ways = (c: ConnectorInstance) => library.connector_defs.find((d) => d.part_id === c.library_part_id)?.cavities.length ?? 0;
  const group = (c: ConnectorInstance) => (ways(c) >= BIG_CONNECTOR_WAYS ? 0 : 1);
  const connectors = [...props.connectors].sort((a, b) => group(a) - group(b));
  const rows = connectors.map((c) => pinoutRows(project, library, c.id, destinationOf));
  const chunks = paginatePinout(
    connectors.map((c, i) => ({
      rows: rows[i],
      rowMm: rows[i].map((_, k) => heights[i]?.rowMm[k] ?? ROW_MM),
      minMm: heights[i]?.minMm ?? pinoutViewMm(rows[i].length),
      notesMm: heights[i]?.notesMm ?? 0,
      group: group(c),
    })),
    { pageMm: paperMm - PAGE_LOSS_MM, titleMm: TITLE_MM, gapMm: GAP_MM },
  );
  return (
    <>
      <div className="pinout-measure" aria-hidden="true">
        <table className="pinout-table" ref={ref}>
          {COLUMNS}
          {connectors.map((c, i) => (
            <tbody key={c.id} className="pinout-block">
              <tr>
                <NameCell connector={c} cont={false} /><td /><td /><td /><PartCell connector={c} library={library} />
                <ViewCell project={project} library={library} connector={c} rows={rows[i].length} />
              </tr>
              <tr><td /><td /><td /><td /><td /><ViewCell project={project} library={library} connector={c} rows={0} notesOnly /></tr>
              {rows[i].map((r, k) => (
                <tr key={k}><td /><td>{r.pin}</td><td>{r.fn}</td><td>{r.goesTo}</td><td /><td /></tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <table className="pinout-table">
        {COLUMNS}
        <thead>
          <tr><th>Nombre</th><th>Pin</th><th>Función</th><th>Termina en</th><th>Conector</th><th>Vista delantera</th></tr>
        </thead>
        {chunks.map((ch, i) => (
          <PinoutChunk key={i} gap={i > 0 && !ch.newPage} newPage={ch.newPage} cont={ch.cont} project={project} library={library} connectorId={connectors[ch.block].id} rows={ch.rows} />
        ))}
      </table>
    </>
  );
}

function NameCell({ connector, rowSpan, cont }: { connector: ConnectorInstance; rowSpan?: number; cont: boolean }) {
  return (
    <td rowSpan={rowSpan} className="pinout-name">
      {connectorName(connector)}
      {/* Impreso, solo el nombre (Martin, 2026-11-26). */}
      {cont && <span className="pinout-id">(cont.)</span>}
      {matesWith(connector) && <span className="pinout-id">{matesWith(connector)}</span>}
    </td>
  );
}

/** La vista delantera y sus notas (o solo las notas, para medirlas). */
function ViewCell({ project, library, connector: c, rows, rowSpan, notesOnly }: { project: ProjectData; library: Library; connector: ConnectorInstance; rows: number; rowSpan?: number; notesOnly?: boolean }) {
  const def = library.connector_defs.find((d) => d.part_id === c.library_part_id);
  const photo = useConnectorImage(def?.part_id, "front");
  // La vista ocupa el alto del bloque (~4,2 mm por renglón), sin estirar los renglones.
  const viewHeight = { "--view-h": `${pinoutViewMm(rows)}mm` } as CSSProperties;
  // Sin vista lateral por ahora (decisión de Martin): solo la delantera.
  // Un conector pendiente igual lleva su dibujo si se sabe la pieza; la nota va debajo.
  return (
    <td rowSpan={rowSpan} className={`pinout-view${c.status === "pending" ? " pinout-pending" : ""}`} style={viewHeight}>
      {!notesOnly && (photo ? (
        <img src={photo} alt={`${c.short_id} front view`} />
      ) : (
        def && <ConnectorFaceView def={def} used={usedCavities(project, c)} fixedSide="front" />
      ))}
      {bigConnector(library, c.library_part_id) && <div className="pinout-views-ref">vistas en grande: al final</div>}
      {c.status === "pending" && <div className="pinout-pending-note">Falta pinout y conector — se envía después</div>}
    </td>
  );
}

function PartCell({ connector, library, rowSpan }: { connector: ConnectorInstance; library: Library; rowSpan?: number }) {
  const def = library.connector_defs.find((d) => d.part_id === connector.library_part_id);
  const part = library.parts.find((p) => p.id === connector.library_part_id);
  const label = partLabel(library, connector.library_part_id);
  // El nombre y, más chico, el número; sin nombre, qué es y su número (Martin, 2026-12-15).
  const named = !!part?.name?.trim();
  return (
    <td rowSpan={rowSpan} className="pinout-connector">
      {named || !def ? label : `${def.series ?? ""} ${def.cavities.length} vías ${GENDER_ES[def.gender]}`.trim()}
      {(named ? partNumberBeside(part) : def && label) && <span className="pinout-pn">{named ? partNumberBeside(part) : label}</span>}
    </td>
  );
}

/**
 * Desde cuántas vías la cara dibujada va además en una hoja aparte, en grande
 * (Martin: en la columna no se leían los números de la ECU, el interco y el motor).
 */
const BIG_CONNECTOR_WAYS = 25;
export const bigConnector = (library: Library, partId: number) => {
  const def = library.connector_defs.find((d) => d.part_id === partId);
  return def && def.cavities.length >= BIG_CONNECTOR_WAYS && connectorFace(def, MIL) ? def : undefined;
};

/** Un tramo de un conector en la hoja de pinout: nombre, conector y vista ocupan todo su alto. */
function PinoutChunk({ gap, newPage, cont, project, library, connectorId, rows }: {
  /** Va a continuación del tramo anterior, separado por un espacio. */
  gap: boolean;
  newPage: boolean;
  cont: boolean;
  project: ProjectData;
  library: Library;
  connectorId: number;
  rows: PinRow[];
}) {
  const c = project.connector_instances.find((x) => x.id === connectorId)!;
  const span = Math.max(rows.length, 1);
  const views = <ViewCell project={project} library={library} connector={c} rows={rows.length} rowSpan={span} />;
  const head = <NameCell connector={c} rowSpan={span} cont={cont} />;
  const connectorCell = <PartCell connector={c} library={library} rowSpan={span} />;
  return (
    <>
      {gap && (
        <tbody aria-hidden="true" className="pinout-gap"><tr><td colSpan={6} /></tr></tbody>
      )}
      <tbody className={newPage ? "pinout-block pinout-new-page" : "pinout-block"}>
        {rows.length === 0 ? (
          <tr>{head}<td /><td /><td />{connectorCell}{views}</tr>
        ) : (
          rows.map((r, i) => (
            <tr key={r.pin + i}>
              {i === 0 && head}
              <td className="pinout-pin">{r.pin}</td>
              <td className={r.fn === "n/c" ? "pinout-nc" : undefined}>{r.fn}</td>
              <td>{r.goesTo}</td>
              {i === 0 && connectorCell}
              {i === 0 && views}
            </tr>
          ))
        )}
      </tbody>
    </>
  );
}
