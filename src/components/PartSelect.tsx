import { partName, partNumberBeside, type Library } from "../model/library";
import { SearchSelect } from "./SearchSelect";

/** Elegir una parte de la biblioteca entre las de una lista (boots, contactos, termos…), buscándola por su nombre. */
export function PartSelect<D extends { part_id: number }>({ library, defs, value, onChange, detail, empty, className }: {
  library: Library;
  defs: D[];
  value: number | null;
  onChange: (partId: number | null) => void;
  /** Lo que ayuda a distinguirla, después del nombre (el calibre, el tamaño de contacto). */
  detail?: (def: D) => string | null;
  empty?: string;
  className?: string;
}) {
  // En el orden de la biblioteca: los termos van por medida.
  const options = defs.flatMap((def) => {
    const part = library.parts.find((p) => p.id === def.part_id);
    if (!part) return [];
    return [{
      value: part.id,
      label: partName(part),
      detail: [detail?.(def), partNumberBeside(part)].filter(Boolean).join(" · ") || undefined,
      fallback: [part.manufacturer, part.description],
    }];
  });
  return <SearchSelect value={value} options={options} onChange={onChange} empty={empty} className={className} />;
}
