/**
 * "Hidden": no va en esta versión del arnés (Martin, 2026-12-21: el chasis sin
 * wastegate). Un conector o un splice se queda cargado, pero ni él ni lo que
 * solo existe por él (sus cables, el splice al que le queda un solo cable, su
 * rama) salen en las hojas, el diagrama o el esquema, ni se cortan ni se
 * compran (núcleo: model/project/built.rs). El conector principal no se oculta.
 */
const TITLES = {
  connector:
    "Not in this version of the harness: it stays loaded, but neither it nor what only exists for it (its wires, a splice left with one wire, its branch) is drawn, printed, cut or bought",
  splice:
    "Not in this version of the harness: the splice and all its wires stay loaded but aren't drawn, printed, cut or bought (e.g. the PDM outputs that only fed a hidden connector)",
};

export function HiddenField({ hidden, kind, isMain = false, onChange, bare }: {
  hidden: boolean;
  kind: keyof typeof TITLES;
  /** El conector principal no se oculta. */
  isMain?: boolean;
  onChange: (hidden: boolean) => void;
  /** Solo la casilla: en una tabla, el título de la columna ya dice qué es. */
  bare?: boolean;
}) {
  const title = isMain ? "The main connector can't be hidden" : TITLES[kind];
  return (
    <label className="check-field" title={title} onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={hidden && !isMain} disabled={isMain} aria-label={bare ? "Hidden: not in this version" : undefined} onChange={(e) => onChange(e.currentTarget.checked)} />
      {!bare && "Not in this version"}
    </label>
  );
}
