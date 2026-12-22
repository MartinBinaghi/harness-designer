import { useCallback, useMemo, useRef, useState } from "react";
import { bestFirst, searchParts } from "../logic/partSearch";
import { SuggestList, type Suggestion } from "./SuggestList";

export interface SearchOption<T extends string | number> {
  value: T;
  label: string;
  detail?: string;
  group?: string;
  /** Otros textos por los que se encuentra si ningún nombre coincide. */
  fallback?: (string | null | undefined)[];
}

/**
 * Un desplegable en el que se busca escribiendo: al hacer clic muestra todo, y
 * al escribir, lo que coincide. Se elige con un clic, o con las flechas y
 * Enter; salir o Esc deja lo que estaba.
 */
export function SearchSelect<T extends string | number>({ value, options, onChange, empty, placeholder, missing, className }: {
  value: T | null;
  options: SearchOption<T>[];
  onChange: (value: T | null) => void;
  /** Texto de la opción "ninguno"; sin esto no se puede dejar vacío. */
  empty?: string;
  placeholder?: string;
  /** Cómo mostrar un valor que no está entre las opciones. */
  missing?: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  /** Lo escrito para buscar; null = muestra lo elegido. */
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const close = useCallback(() => {
    setOpen(false);
    setQuery(null);
  }, []);

  const current = options.find((o) => o.value === value);
  const found = useMemo(() => {
    if (!open) return [];
    const matching = searchParts(options, query ?? "", (o) => ({ main: [o.label], fallback: [o.detail, ...(o.fallback ?? [])] }));
    return bestFirst(matching, query ?? "", (o) => o.label);
  }, [open, options, query]);
  // Con la lista entera a la vista: "ninguno" va primero, y los grupos llevan su título.
  const whole = !query?.trim();
  const none = empty !== undefined && whole;
  const items: Suggestion[] = [
    ...(none ? [{ key: "", label: empty }] : []),
    ...found.map((o) => ({ key: String(o.value), label: o.label, detail: o.detail, group: whole ? o.group : undefined })),
  ];

  function show() {
    if (open) return;
    setOpen(true);
    setActive(options.indexOf(current!) + (current && none ? 1 : 0));
  }
  function pick(index: number) {
    const option = none && index === 0 ? null : found[index - (none ? 1 : 0)];
    close();
    if (option === undefined) return;
    if ((option?.value ?? null) !== value) onChange(option?.value ?? null);
  }

  return (
    <>
      <input
        ref={input}
        className={`search-select ${className ?? ""}`}
        role="combobox"
        data-draft={query !== null || undefined}
        aria-expanded={open}
        aria-autocomplete="list"
        value={query ?? current?.label ?? (value !== null ? (missing ?? `${value} (missing)`) : "")}
        title={query === null ? [current?.label, current?.detail].filter(Boolean).join(" · ") : undefined}
        placeholder={placeholder ?? empty ?? "choose…"}
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => {
          // Al soltar el botón se pierde la selección que hizo el foco: lo escrito se metería en el medio del nombre.
          if (!open) e.currentTarget.select();
          show();
        }}
        onBlur={close}
        onChange={(e) => {
          setQuery(e.currentTarget.value);
          setOpen(true);
          setActive(e.currentTarget.value.trim() ? 0 : -1);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) return show();
            setActive((i) => Math.max(0, Math.min(items.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
          }
          if (e.key === "Enter" && open) {
            e.preventDefault(); // que no envíe el formulario donde está
            if (items[active]) pick(active);
          }
          if (e.key === "Escape" && open) {
            e.preventDefault(); // que no cierre también la ventana donde está
            e.stopPropagation();
            close();
          }
        }}
      />
      {open && input.current && (
        <SuggestList input={input.current} items={items.length > 0 ? items : [{ key: "nothing", label: "nothing matches" }]} active={active} onPick={(i) => items.length > 0 && pick(i)} onClose={close} />
      )}
    </>
  );
}
