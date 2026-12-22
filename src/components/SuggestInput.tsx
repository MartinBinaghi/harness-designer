import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SuggestList, type Suggestion } from "./SuggestList";

/**
 * Un campo de texto libre con sugerencias (a dónde va un cable, un color): las
 * flechas se mueven por la lista; Enter, Tab o un clic eligen. Se confirma al
 * salir o con Enter, y Esc vuelve a lo guardado. Para elegir solo entre lo que
 * hay (una parte), SearchSelect.
 */
export function SuggestInput({ value, suggest, onCommit, pickFirst, label, placeholder, className, title }: {
  value: string;
  /** Qué ofrecer para lo escrito; `untouched`: todavía muestra lo guardado. */
  suggest: (text: string, untouched: boolean) => Suggestion[];
  /** `false`: no se pudo; lo escrito queda para corregirlo. */
  onCommit: (text: string) => boolean | void;
  /** Al escribir, la primera sugerencia ya queda elegida (lo escrito solo vale si está en la lista). */
  pickFirst?: boolean;
  label: string;
  placeholder?: string;
  className?: string;
  title?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  // Lo escrito sin confirmar; null = muestra lo guardado. También en una ref: Enter
  // confirma y pasa el foco en el mismo evento, y al salir se confirmaría otra vez.
  const [draft, showDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const setDraft = (text: string | null) => {
    pending.current = text;
    showDraft(text);
  };
  // Cambió por otro lado (deshacer, otra pantalla): lo escrito era sobre el valor de antes.
  useEffect(() => setDraft(null), [value]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const close = useCallback(() => setOpen(false), []);
  const text = draft ?? value;
  const items = useMemo(() => (open ? suggest(text, draft === null) : []), [open, suggest, text, draft]);

  /** Confirma lo escrito; `false` si no se pudo. */
  function commit(): boolean {
    const written = pending.current?.trim();
    setOpen(false);
    pending.current = null;
    if (written !== undefined && written !== value && onCommit(written) === false) {
      pending.current = written;
      return false;
    }
    setDraft(null);
    return true;
  }
  function write(next: string) {
    setDraft(next);
    setOpen(true);
    setActive(pickFirst && next.trim() ? 0 : -1);
  }
  /** `false`: hay que quedarse en el campo (falta elegir la vía, o no se pudo). */
  function pick(item: Suggestion): boolean {
    if (item.opens) {
      write(item.label);
      return false;
    }
    setDraft(item.label);
    return commit();
  }

  return (
    <>
      <input
        ref={input}
        className={className}
        data-draft={draft !== null || undefined}
        value={text}
        placeholder={placeholder}
        title={draft === null ? title : undefined}
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={open}
        onChange={(e) => write(e.currentTarget.value)}
        onClick={() => {
          if (!text && !open) {
            setOpen(true);
            setActive(-1);
          }
        }}
        onBlur={() => commit()}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.max(open ? 0 : -1, Math.min(items.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
          }
          const item = open ? items[active] : undefined;
          if (e.key === "Enter" || (e.key === "Tab" && (item || draft !== null))) {
            if (!(item ? pick(item) : commit())) e.preventDefault();
          }
          if (e.key === "Escape" && (open || draft !== null)) {
            e.preventDefault(); // que no cierre también la ventana donde está
            setDraft(null);
            setOpen(false);
          }
        }}
      />
      {open && items.length > 0 && input.current && <SuggestList input={input.current} items={items} active={active} onPick={(i) => pick(items[i])} onClose={close} />}
    </>
  );
}
