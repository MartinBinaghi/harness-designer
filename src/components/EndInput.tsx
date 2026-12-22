import { useCallback } from "react";
import type { ProjectData, WireEnd } from "../model/project";
import type { Library } from "../model/library";
import { BLANK_END, endLabel } from "../logic/projectEdit";
import { browseEnds, parseEnd, searchEnds, type EndChoice } from "../logic/goesTo";
import { SuggestInput } from "./SuggestInput";
import type { Suggestion } from "./SuggestList";

/**
 * La punta de un cable, escrita: "Goes to" en el pinout, From / To en Wires y en
 * el Inspector. Cada destino de la lista dice qué función cumple y si está
 * libre, así no hay que ir a su conector a mirarlo, y también se busca por
 * función. Con el campo vacío, un clic muestra a dónde se puede ir.
 */
export function EndInput({ project, library, choices, end, label, fn, other, onChange, onProblem, className }: {
  project: ProjectData;
  library: Library;
  /** `endChoices`, una sola vez para toda la tabla. */
  choices: EndChoice[];
  end: WireEnd | null;
  label: string;
  /** La función de este cable: las vías que esperan una igual se ofrecen primero. */
  fn?: string | null;
  /** La otra punta del cable: su conector no se ofrece. */
  other: WireEnd | null;
  /** Devuelve por qué no se pudo, o nada. */
  onChange: (end: WireEnd) => string | void;
  onProblem: (message: string) => void;
  className?: string;
}) {
  const value = end ? endLabel(project, end).replace(/^—$/, "") : "";
  const suggest = useCallback(
    (text: string, untouched: boolean): Suggestion[] => {
      if (!text.trim()) return browseEnds(project, choices, fn, other).map((item) => ({ key: `${item.group}-${item.label}`, ...item }));
      // Sobre lo ya cargado, las flechas ofrecen las demás vías del mismo conector.
      const pin = text.lastIndexOf(":");
      const query = untouched && end?.kind === "cavity" && pin > 0 ? text.slice(0, pin + 1) : text;
      return searchEnds(choices, query).map((c) => ({ key: c.label, label: c.label, detail: c.detail }));
    },
    [project, choices, fn, other, end?.kind],
  );
  return (
    <SuggestInput
      value={value}
      suggest={suggest}
      pickFirst
      label={label}
      placeholder="choose or type…"
      title={value ? [value, choices.find((c) => !c.hidden && c.label === value)?.detail].filter(Boolean).join(" · ") : undefined}
      className={className}
      onCommit={(text) => {
        const next = text ? parseEnd(project, library, text) : BLANK_END;
        const problem = next ? onChange(next) : `"${text}" isn't a pin, splice, ground or component of this harness (if two have that name, pick one from the list).`;
        if (problem) onProblem(problem);
        return !problem;
      }}
    />
  );
}
