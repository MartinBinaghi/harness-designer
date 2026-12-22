import { useState } from "react";
import { HelpIcon } from "../components/icons";
import type { Library } from "../model/library";
import type { Finding, ProjectData, Selection } from "../model/project";
import { acceptFindings, applySuggestedSignalTypes, unacceptFinding } from "../logic/projectEdit";

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData) => void;
  library: Library;
  findings: Finding[];
  selection: Selection;
  onSelect: (s: Selection) => void;
}

function isSelected(selection: Selection, target: Finding["target"]): boolean {
  return !!target && !!selection && selection.kind === target.kind && selection.id === target.id;
}

const canAccept = (f: Finding) => f.acceptable;
const hasSuggestion = (f: Finding) => f.suggested_signal_type_id !== null;

export default function Checks({ project, setProject, library, findings, selection, onSelect }: Props) {
  const [showHelp, setShowHelp] = useState(false);
  // Lo que se está por aceptar (uno, o todos los de un grupo) y la nota de por qué.
  const [accepting, setAccepting] = useState<{ messages: string[]; what: string } | null>(null);
  const [note, setNote] = useState("");

  if (!project) {
    return <p>Open or load a project first (Topology tab).</p>;
  }

  const active = findings.filter((f) => f.accepted == null);
  const accepted = findings.filter((f) => f.accepted != null);
  // Aceptados que ya no aparecen: quedan guardados, y si el mismo texto vuelve
  // se aceptaría solo. Se muestran para poder borrarlos.
  const found = new Set(findings.map((f) => f.message));
  const stale = (project.accepted_findings ?? []).filter((a) => !found.has(a.message));
  const errors = active.filter((f) => f.severity === "error");
  const warnings = active.filter((f) => f.severity === "warning");

  function startAccepting(messages: string[], what: string) {
    setAccepting({ messages, what });
    setNote("");
  }

  function confirmAccepting() {
    if (!accepting || !project) return;
    setProject(acceptFindings(project, accepting.messages, note));
    setAccepting(null);
  }

  function applySuggestions(list: Finding[]) {
    if (project) setProject(applySuggestedSignalTypes(project, library, list));
  }

  function renderFinding(f: Finding, i: number, severityClass: string) {
    const clickable = f.target !== null;
    return (
      <li
        key={i}
        className={`finding ${severityClass}${clickable ? ` selectable-row${isSelected(selection, f.target) ? " selected-row" : ""}` : ""}`}
        onClick={clickable ? () => onSelect(f.target) : undefined}
      >
        <span className="finding-text">
          {f.message}
          {f.accepted != null && <span className="finding-note">Accepted{f.accepted ? `: ${f.accepted}` : ""}</span>}
        </span>
        {f.accepted == null && hasSuggestion(f) && (
          <button
            type="button"
            className="finding-action"
            title="Give this wire the suggested signal type (and its color, if the wire has none)"
            onClick={(e) => {
              e.stopPropagation();
              applySuggestions([f]);
            }}
          >
            Set {library.signal_types.find((t) => t.id === f.suggested_signal_type_id)?.name}
          </button>
        )}
        {f.accepted != null ? (
          <button
            type="button"
            className="finding-action"
            title="Count it again as an error or warning"
            onClick={(e) => {
              e.stopPropagation();
              setProject(unacceptFinding(project!, f.message));
            }}
          >
            Restore
          </button>
        ) : (
          canAccept(f) && (
            <button
              type="button"
              className="finding-action"
              title="It's known and fine for this harness: keep it here, but don't count it"
              onClick={(e) => {
                e.stopPropagation();
                startAccepting([f.message], "this finding");
              }}
            >
              Accept
            </button>
          )
        )}
      </li>
    );
  }

  // Un grupo por verificación ("Pending connectors (29)"), desplegable: los
  // errores abiertos, las advertencias cerradas, para ver primero lo grave.
  function renderGroups(list: Finding[], severityClass: (f: Finding) => string, open: boolean, acceptAll: boolean) {
    const groups = new Map<string, Finding[]>();
    for (const f of list) groups.set(f.group || f.message, [...(groups.get(f.group || f.message) ?? []), f]);
    return [...groups].map(([title, items]) => {
      const acceptable = items.filter(canAccept);
      const suggested = items.filter((f) => f.accepted == null && hasSuggestion(f));
      return (
        <details key={title} className="findings-group" open={open || items.some((f) => isSelected(selection, f.target))}>
          <summary>
            {title} <span className="findings-count">{items.length}</span>
            {suggested.length > 1 && (
              <button
                type="button"
                className="finding-action"
                title="Give every wire below its suggested signal type (and its color, if it has none)"
                onClick={(e) => {
                  e.preventDefault();
                  applySuggestions(suggested);
                }}
              >
                Set all {suggested.length}
              </button>
            )}
            {acceptAll && acceptable.length > 1 && (
              <button
                type="button"
                className="finding-action"
                onClick={(e) => {
                  e.preventDefault();
                  startAccepting(
                    acceptable.map((f) => f.message),
                    `the ${acceptable.length} findings of "${title}"`,
                  );
                }}
              >
                Accept all
              </button>
            )}
          </summary>
          <ul className="findings">{items.map((f, i) => renderFinding(f, i, severityClass(f)))}</ul>
        </details>
      );
    });
  }

  return (
    <>
      <p className="status" style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
        {errors.length} error{errors.length === 1 ? "" : "s"}, {warnings.length} warning{warnings.length === 1 ? "" : "s"}
        {accepted.length > 0 && ` · ${accepted.length} accepted`}
        <button
          className="icon-button"
          title="How highlighting works"
          aria-label="How highlighting works"
          aria-expanded={showHelp}
          onClick={() => setShowHelp(!showHelp)}
        >
          <HelpIcon />
        </button>
      </p>
      {showHelp && (
        <p className="hint">
          Clicking a finding selects the element it refers to (a connector, wire, segment…). Every finding about
          that same element is highlighted, not just the one you clicked — e.g. several findings on X4 light up
          together. Findings that involve a list of wires (like a net with mismatched names) aren't clickable.
          A finding that's known and fine for this harness can be accepted, with a note: it stays under
          Accepted but no longer counts. If its text changes (another value, another name), it comes back.
        </p>
      )}

      {accepting && (
        <form
          className="accept-form"
          data-draft
          onSubmit={(e) => {
            e.preventDefault();
            confirmAccepting();
          }}
        >
          <span>Accept {accepting.what}. Why?</span>
          <input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Escape" && setAccepting(null)}
            placeholder="e.g. crimped 18 AWG anyway, tested"
            aria-label="Why it's accepted"
          />
          <button type="submit">Accept</button>
          <button type="button" onClick={() => setAccepting(null)}>
            Cancel
          </button>
        </form>
      )}

      {findings.length === 0 && <p className="hint">No issues found.</p>}

      {errors.length > 0 && (
        <section>
          <h3>Errors</h3>
          {renderGroups(errors, () => "finding-error", true, true)}
        </section>
      )}

      {warnings.length > 0 && (
        <section>
          <h3>Warnings</h3>
          {renderGroups(warnings, () => "finding-warning", false, true)}
        </section>
      )}

      {(accepted.length > 0 || stale.length > 0) && (
        <section>
          <h3>Accepted</h3>
          {renderGroups(accepted, () => "finding-accepted", false, false)}
          {stale.length > 0 && (
            <details className="findings-group">
              <summary>
                No longer found <span className="findings-count">{stale.length}</span>
              </summary>
              <p className="hint">Accepted once, but they don't come up anymore. If the same text came back, it would be accepted again without asking: remove the ones you don't want kept.</p>
              <ul className="findings">
                {stale.map((a) => (
                  <li key={a.message} className="finding finding-accepted">
                    <span className="finding-text">
                      {a.message}
                      <span className="finding-note">Accepted{a.note ? `: ${a.note}` : ""}</span>
                    </span>
                    <button type="button" className="finding-action" onClick={() => setProject(unacceptFinding(project, a.message))}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </>
  );
}
