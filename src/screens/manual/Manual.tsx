import { chapters, type ManualTab } from "./chapters";

/**
 * Manual del programa: índice a la izquierda y todos los capítulos en una sola
 * página (así Ctrl+F busca en todo). En castellano, para quien lo usa en el
 * taller; los botones y campos, con el nombre en inglés con que se ven.
 */
export default function Manual({ onOpen }: { onOpen: (tab: ManualTab) => void }) {
  return (
    <div className="manual" lang="es">
      <nav className="manual-index" aria-label="Índice del manual">
        {chapters.map((c, i) => (
          <button key={c.id} className="link-button" onClick={() => document.getElementById(`manual-${c.id}`)?.scrollIntoView()}>
            {i + 1}. {c.title}
          </button>
        ))}
      </nav>
      <div className="manual-text">
        {chapters.map((c, i) => (
          <article key={c.id} id={`manual-${c.id}`}>
            <h2>
              {i + 1}. {c.title}
            </h2>
            {c.tabs && (
              <p className="manual-tabs">
                {c.tabs.map((t) => (
                  <button key={t} className="button-ghost-accent" onClick={() => onOpen(t)}>
                    Ir a {t}
                  </button>
                ))}
              </p>
            )}
            {c.body}
          </article>
        ))}
      </div>
    </div>
  );
}
