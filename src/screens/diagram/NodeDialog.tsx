import { useEffect, useRef, useState } from "react";
import { usedCavities } from "../../logic/projectEdit";
import { connectorName } from "../../logic/names";
import { CloseIcon } from "../../components/icons";
import { ConnectorPartSelect } from "../../components/ConnectorPartSelect";
import { ConnectorPinout } from "../../components/ConnectorPinout";
import { ConnectorViews } from "../../components/ConnectorViews";
import type { ProjectData, Selection } from "../../model/project";
import { partNameAndNumber, type ConnectorChoice, type Library } from "../../model/library";
import type { CostReport, GaugeFacts, PinDestinations } from "../../model/calc";

/**
 * Ventana de un nodo (doble clic): si es un extremo sin conector, se le asigna
 * uno de la biblioteca; si tiene, muestra su cara y su pinout, que se carga ahí
 * mismo (es el de la pestaña Connectors). Se cierra con "Done", la ×, Esc o un
 * clic afuera.
 */
export function NodeDialog({ project, setProject, library, report, destinations, gauges, selection, onSelect, nodeId, onClose, onAssign, onOpen }: {
  project: ProjectData;
  setProject: (p: ProjectData) => void;
  library: Library;
  report: CostReport | null;
  destinations: Map<number, PinDestinations>;
  gauges: GaugeFacts | null;
  selection: Selection;
  onSelect: (s: Selection) => void;
  nodeId: number;
  onClose: () => void;
  onAssign: (connectorDefId: number, name: string, deviceConnectorId: number | null) => void;
  /** Ir a otra pestaña. */
  onOpen: (tab: "Library" | "Connectors") => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  // Solo cierra un clic que empieza y termina afuera: seleccionar texto
  // arrastrando hasta el borde de la ventana no la cierra.
  const pressedOutside = useRef(false);
  const [choice, setChoice] = useState<ConnectorChoice | null>(null);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const connector = project.connector_instances.find((c) => c.node_id === nodeId);
  const node = project.nodes.find((n) => n.id === nodeId)!;
  const goTo = (tab: "Library" | "Connectors") => {
    onClose();
    if (connector) onSelect({ kind: "connector", id: connector.id }); // en Connectors se abre en este
    onOpen(tab);
  };

  let body;
  if (connector) {
    const def = library.connector_defs.find((d) => d.part_id === connector.library_part_id);
    body = (
      <>
        <p className="dg-dialog-sub">
          {partNameAndNumber(library, connector.library_part_id)}
          {/* Con nombre, ya lo dice. */}
          {def && !library.parts.find((p) => p.id === connector.library_part_id)?.name ? ` · ${[def.series, `${def.cavities.length}-way`, def.gender].filter(Boolean).join(" ")}` : ""}
        </p>
        <p className="hint">For each pin, write what it is and where it goes: its wire is created by itself.</p>
        {notice && <p className="diagram-notice" role="status">{notice}</p>}
        <div className="dg-dialog-connector">
          <ConnectorViews library={library} partId={connector.library_part_id} only="front" used={usedCavities(project, connector)} />
          <div className="dg-dialog-pinout">
            <ConnectorPinout
              project={project}
              library={library}
              connector={connector}
              report={report}
              destinations={destinations}
              gauges={gauges}
              selection={selection}
              onSelect={onSelect}
              setProject={setProject}
              apply={(result) => {
                setNotice(typeof result === "string" ? result : null);
                if (typeof result !== "string") setProject(result);
              }}
              onOpenLibrary={() => goTo("Library")}
            />
          </div>
        </div>
      </>
    );
  } else if (node.kind === "connector_end") {
    body = (
      <form
        className="dg-dialog-form"
        data-draft
        onSubmit={(e) => {
          e.preventDefault();
          if (choice) onAssign(choice.partId, name.trim(), choice.deviceConnectorId);
        }}
      >
        <label>
          Part
          <ConnectorPartSelect
            library={library}
            partId={choice?.partId ?? null}
            deviceConnectorId={choice?.deviceConnectorId ?? null}
            placeholder="choose…"
            onChange={setChoice}
          />
        </label>
        <p className="hint">
          Not in the list? <button type="button" className="link-button" onClick={() => goTo("Library")}>Add it in Library</button>
        </p>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="e.g. Oil Temp" />
        </label>
        <button type="submit" className="button-primary" disabled={!choice}>Assign connector</button>
      </form>
    );
  } else {
    body =
      node.kind === "ground_point" ? (
        <p className="hint">Ground point: click the node once and, in the Inspector, “+ Create the ground point here”; there you pick its ring lug and name.</p>
      ) : (
        <p className="hint">Nothing to show for a {node.kind.replace("_", " ")} here — use the Inspector.</p>
      );
  }

  const title = connector ? `${connectorName(connector)} · pinout` : node.kind === "connector_end" ? "Connector for this end" : `Node ${nodeId}`;
  return (
    <dialog
      ref={dialog}
      className={connector ? "dg-dialog dg-dialog-wide" : "dg-dialog"}
      aria-label={title}
      onClose={(e) => e.target === e.currentTarget && onClose()}
      onMouseDown={(e) => (pressedOutside.current = e.target === e.currentTarget)}
      onClick={(e) => pressedOutside.current && e.target === e.currentTarget && onClose()}
    >
      <div className="dg-dialog-frame">
        <div className="dg-dialog-head">
          <span>{title}</span>
          <button className="dg-dialog-close" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <div className="dg-dialog-body">{body}</div>
        <div className="dg-dialog-foot">
          {connector && (
            <button onClick={() => goTo("Connectors")} title="Its part, termination, status, paste a pinout…">
              More in Connectors
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className={connector ? "button-primary" : undefined} onClick={onClose}>{connector ? "Done" : "Close"}</button>
        </div>
      </div>
    </dialog>
  );
}
