/**
 * Lo que se está escribiendo y todavía no es parte del arnés ni de la biblioteca:
 * una búsqueda, un número o un destino sin confirmar, un formulario (`data-draft`),
 * un texto para pegar. Ctrl+Z ahí deshace lo escrito, no un cambio del documento.
 */
function draftField(): HTMLInputElement | HTMLTextAreaElement | null {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement) return el;
  if (!(el instanceof HTMLInputElement)) return null;
  return el.type === "search" || el.closest("[data-draft]") || el.value !== el.defaultValue ? el : null;
}

export const writingDraft = (): boolean => draftField() !== null;

/** Confirma el campo que se está escribiendo, como si se saliera de él, y deja el cursor donde estaba: antes de guardar o cerrar con el teclado. */
export function commitDraft(): void {
  const el = draftField();
  el?.blur();
  el?.focus();
}
