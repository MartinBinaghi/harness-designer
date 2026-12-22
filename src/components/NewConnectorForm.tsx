import { useState } from "react";
import type { ConnectorChoice, Library } from "../model/library";
import { ConnectorPartSelect } from "./ConnectorPartSelect";

/**
 * Un conector nuevo: primero su pieza (una carcasa o el conector de un
 * dispositivo) y su nombre. Lo usan la ventana de un extremo del diagrama y
 * "+ New connector", que antes ponía la primera pieza de la biblioteca sin decirlo.
 */
export function NewConnectorForm({ library, submit, onSubmit, onCancel, onOpenLibrary }: {
  library: Library;
  /** Qué dice el botón. */
  submit: string;
  onSubmit: (choice: ConnectorChoice, name: string) => void;
  onCancel?: () => void;
  onOpenLibrary: () => void;
}) {
  const [choice, setChoice] = useState<ConnectorChoice | null>(null);
  const [name, setName] = useState("");
  return (
    <form
      className="new-connector"
      data-draft
      onSubmit={(e) => {
        e.preventDefault();
        if (choice) onSubmit(choice, name.trim());
      }}
    >
      <label>
        <span className="field-label">Part</span>
        <ConnectorPartSelect library={library} partId={choice?.partId ?? null} deviceConnectorId={choice?.deviceConnectorId ?? null} placeholder="choose…" onChange={setChoice} />
      </label>
      <label>
        <span className="field-label">Name</span>
        <input value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="e.g. Oil Temp" />
      </label>
      <p className="hint">
        Not in the list? <button type="button" className="link-button" onClick={onOpenLibrary}>Add it in Library</button>
      </p>
      <span className="new-connector-actions">
        <button type="submit" className="button-primary" disabled={!choice}>{submit}</button>
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
      </span>
    </form>
  );
}
