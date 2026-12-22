import { useCallback, useMemo, useRef, useState } from "react";
import { searchEnds, type EndChoice } from "../logic/projectEdit";
import { SuggestList } from "./SuggestList";

/**
 * "Goes to": texto libre con una lista propia de destinos que contienen lo
 * escrito (`searchEnds`); flechas para moverse, Enter o clic para elegir. Se
 * confirma con Enter o al salir; Esc vuelve al valor guardado.
 */
export function GoesToInput({ initial, choices, onCommit }: { initial: string; choices: EndChoice[]; onCommit: (text: string) => void }) {
  const [text, setText] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const found = useMemo(() => (open ? searchEnds(choices, text) : []), [open, choices, text]);
  const close = useCallback(() => setOpen(false), []);
  const commit = (value = text) => {
    setOpen(false);
    if (value.trim() !== initial) onCommit(value.trim());
  };
  const pick = (label: string) => {
    setText(label);
    commit(label);
  };
  return (
    <>
      <input
        ref={input}
        className="cn-cell cn-mono"
        data-draft={text !== initial || undefined}
        value={text}
        placeholder="X4:2, SP1, G1, PDM30 OUT11…"
        aria-label="Goes to"
        aria-autocomplete="list"
        onChange={(e) => {
          setText(e.currentTarget.value);
          setOpen(true);
          setActive(-1);
        }}
        onBlur={() => commit()}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((i) => Math.max(-1, Math.min(found.length - 1, i + step)));
          }
          if (e.key === "Enter") {
            if (active >= 0 && found[active]) pick(found[active]);
            else commit();
          }
          if (e.key === "Escape" && (open || text !== initial)) {
            e.preventDefault(); // que no cierre también la ventana donde está
            setText(initial);
            setOpen(false);
          }
        }}
      />
      {open && found.length > 0 && input.current && (
        <SuggestList input={input.current} items={found.map((label) => ({ key: label, label }))} active={active} onPick={(i) => pick(found[i])} onClose={close} />
      )}
    </>
  );
}
