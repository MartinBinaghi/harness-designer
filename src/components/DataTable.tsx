import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { columnWidths, resizedColumns, type ColumnSize } from "../logic/columnWidths";
import { useSavedWidths } from "../platform/savedWidths";
import { ResizeHandle } from "./ResizeHandle";
import { ResetIcon } from "./icons";

export interface Column extends ColumnSize {
  label?: ReactNode;
  title?: string;
  /** Números: título y valores a la derecha, para compararlos de un vistazo (las celdas llevan la clase `num`). */
  numeric?: boolean;
}

/** Ajustar al contenido no pasa de esto: un texto larguísimo no se lleva toda la pantalla. */
const MAX_FIT = 640;

/**
 * Las tablas de la pantalla (Martin, 2026-12-22): cada columna se ensancha
 * arrastrando el borde de su título, y con doble clic queda del ancho de su
 * contenido; se recuerda en esta computadora. Lo que no entra se lee entero al
 * pasar el mouse. El título queda a la vista al bajar, y Enter pasa a la misma
 * columna de la fila siguiente, como en una planilla.
 *
 * `columns` tiene que tener una entrada por celda de cada fila, en orden. Con
 * `fill`, la tabla ocupa el alto que queda y se desplaza adentro (la pantalla
 * tiene una sola); si no, se desplaza la pantalla.
 */
export function DataTable({ id, columns, fill, className, children }: {
  /** Con qué nombre se recuerdan sus anchos. */
  id: string;
  columns: Column[];
  fill?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [chosen, save] = useSavedWidths(id);
  const box = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const [available, setAvailable] = useState(0);
  useLayoutEffect(() => {
    const el = box.current!;
    // Oculta (otra pestaña a la vista) mide 0: se deja como estaba.
    const measure = () => el.clientWidth > 0 && setAvailable(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const widths = columnWidths(columns, chosen, available);

  return (
    <div ref={box} className={`dt-box${fill ? " dt-fill" : ""}`}>
      <table ref={table} className={`dt ${className ?? ""}`} style={{ width: widths.reduce((a, b) => a + b, 0) }} onMouseOver={showWhole} onKeyDown={moveDown}>
        <colgroup>
          {columns.map((c, i) => (
            <col key={c.id} style={{ width: widths[i] }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={c.id} title={c.title} className={c.numeric ? "num" : undefined}>
                <span className="dt-label">{c.label}</span>
                {i === columns.length - 1 && Object.keys(chosen).length > 0 && (
                  <button className="dt-reset" onClick={() => save({})} title="Put every column back to its original width" aria-label="Reset column widths">
                    <ResetIcon />
                  </button>
                )}
                {c.label && (
                  <ResizeHandle
                    className="dt-handle"
                    title="Drag to change the width; double-click to fit the text"
                    onStart={() => (dx) => save(resizedColumns(columns, chosen, widths, i, widths[i] + dx))}
                    onDoubleClick={() => save(resizedColumns(columns, chosen, widths, i, contentWidth(table.current!, i)))}
                  />
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

type TextField = HTMLInputElement | HTMLSelectElement;
const FIELDS = "input:not([type=checkbox]), select";
const textOf = (field: TextField) => (field instanceof HTMLSelectElement ? (field.selectedOptions[0]?.text ?? "") : field.value);

let ruler: CanvasRenderingContext2D | null = null;
/** Cuánto le sobra (o le falta, si es negativo) a un campo para que se lea su texto. */
function fieldSlack(field: TextField): number {
  const style = getComputedStyle(field);
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const text = textOf(field) || (field instanceof HTMLInputElement ? field.placeholder : "");
  return field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - ruler.measureText(text).width;
}

/** Lo mismo para el texto suelto de una celda o de un renglón suyo. */
function textSlack(el: HTMLElement): number {
  const style = getComputedStyle(el);
  const range = document.createRange();
  range.selectNodeContents(el);
  return el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - range.getBoundingClientRect().width;
}

/** El ancho con el que se lee entero todo lo de una columna, con su título. */
function contentWidth(table: HTMLTableElement, index: number): number {
  let widest = 0;
  for (const row of table.rows) {
    const cell = row.cells[index];
    if (!cell) continue;
    const fields = [...cell.querySelectorAll<TextField>(FIELDS)];
    // Del título, solo su texto: el borde que se arrastra llega hasta el final de la celda.
    const notes = cell.tagName === "TH" || fields.length > 0 ? [...cell.querySelectorAll<HTMLElement>(".dt-label, .cell-note")] : [cell];
    const slack = Math.min(...fields.map(fieldSlack), ...notes.map(textSlack));
    widest = Math.max(widest, cell.offsetWidth - slack + 4);
  }
  return Math.min(MAX_FIT, Math.ceil(widest));
}

/** Al pasar por algo que no entra en su columna, su texto entero en el tooltip. */
function showWhole(e: MouseEvent) {
  const el = (e.target as HTMLElement).closest<HTMLElement>(`${FIELDS}, .cell-note, td`);
  if (!el || (el.title && el.dataset.whole === undefined)) return; // ya explica otra cosa
  const field = el.matches(FIELDS) ? (el as TextField) : null;
  const cut = field ? fieldSlack(field) < 0 : el.scrollWidth > el.clientWidth;
  if (cut) {
    el.title = field ? textOf(field) : el.innerText;
    el.dataset.whole = "";
  } else if (el.dataset.whole !== undefined) {
    el.removeAttribute("title");
    delete el.dataset.whole;
  }
}

/** Enter baja a la misma columna de la fila siguiente (con Shift, sube). El campo confirma solo, al perder el foco. */
function moveDown(e: KeyboardEvent) {
  const from = e.target as HTMLElement;
  if (e.key !== "Enter" || e.defaultPrevented || e.ctrlKey || e.altKey || !from.matches("input:not([type=checkbox])")) return;
  const cell = from.closest("td")!;
  const step = e.shiftKey ? "previousElementSibling" : "nextElementSibling";
  for (let row = cell.parentElement![step] as HTMLTableRowElement | null; row; row = row[step] as HTMLTableRowElement | null) {
    const next = row.cells[cell.cellIndex]?.querySelector<HTMLInputElement>("input:not([type=checkbox])");
    if (!next) continue;
    e.preventDefault();
    next.focus();
    next.select();
    return;
  }
}
