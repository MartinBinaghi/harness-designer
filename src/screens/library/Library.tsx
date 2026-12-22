import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { partLabel, type Library, type Part } from "../../model/library";
import { removePart, type PartListKey } from "../../logic/libraryEdit";
import { FolderIcon } from "../../components/icons";
import { fileName, pickFileToOpen, pickFileToSave } from "../../platform/fileDialogs";
import type { ProjectData } from "../../model/project";
import { ConnectorDefsTab } from "./ConnectorsTab";
import { DeviceDefsTab } from "./DevicesTab";
import { AccessoryDefsTab, ComponentDefsTab, ContactDefsTab, CoveringDefsTab, SealPlugDefsTab, SpliceDefsTab, TMoldDefsTab, WireDefsTab } from "./PartTabs";
import { SignalTypesTab } from "./SignalTypesTab";

const TABS = [
  "Connectors",
  "Devices",
  "Contacts",
  "Seal plugs",
  "Wires",
  "Splices",
  "Components",
  "Coverings",
  "Boots",
  "T-molds",
  "Color code",
] as const;
type Tab = (typeof TABS)[number];

interface ScreenProps {
  library: Library;
  setLibrary: (l: Library) => void;
  /** El backend ya tiene la biblioteca nueva (open_library/demo_library); esto solo refleja el espejo local. */
  loadLibrary: (l: Library) => void;
  /** Descarta cualquier edición pendiente antes de reemplazar el documento entero. */
  cancelLibraryEdits: () => void;
  /** Manda cualquier edición pendiente al backend ya, sin esperar la pausa de tipeo. */
  flushLibraryEdits: () => Promise<void>;
  /** Hay cambios que todavía no se guardaron (se guardan solos, tras una pausa de tipeo). */
  saving: boolean;
  /** Por qué no se pudo guardar el último cambio, si falló. */
  saveError: string | null;
  filePath: string;
  setFilePath: (p: string) => void;
  /** Proyecto abierto, para mostrar dónde se usa cada conector. */
  project: ProjectData | null;
}

/** La biblioteca no tiene botón de guardar: acá se ve que lo cargado quedó guardado (o por qué no). */
function SaveState({ inFile, saving, error }: { inFile: boolean; saving: boolean; error: string | null }) {
  if (error) return <span className="lib-save lib-save-error" role="alert">{error}</span>;
  if (!inFile) return <span className="lib-save lib-save-error">Not saved yet: choose a file with “Save as…”</span>;
  return (
    <span className="lib-save" title="Everything you change in the library is saved by itself, as you type">
      {saving ? "Saving…" : "✓ All changes saved"}
    </span>
  );
}

export default function LibraryScreen({ library, setLibrary, loadLibrary, cancelLibraryEdits, flushLibraryEdits, saving, saveError, filePath, setFilePath, project }: ScreenProps) {
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<Tab>("Connectors");

  async function openLibrary() {
    const path = await pickFileToOpen("library");
    if (!path) return;
    cancelLibraryEdits();
    try {
      const data = await invoke<Library>("open_library", { path });
      loadLibrary(data);
      setFilePath(path);
      setStatus(`Opened ${fileName(path)}`);
    } catch (err) {
      setStatus(`Error opening file: ${err}`);
    }
  }

  // Los cambios se guardan solos en el archivo abierto; "Save as" lo copia a
  // otro archivo, que pasa a ser el de la biblioteca (y el que se abre al iniciar).
  async function saveLibraryAs() {
    const path = await pickFileToSave("library", "library.db");
    if (!path) return;
    try {
      await flushLibraryEdits();
      await invoke("save_library", { path });
      setFilePath(path);
      setStatus(`Saved ${fileName(path)}`);
    } catch (err) {
      setStatus(`Error saving file: ${err}`);
    }
  }

  // Suma las partes estandarizadas que falten (DT/DTM/DTP con contactos y tapones, Superseal, M22759/32, termos) como
  // una edición más: se puede deshacer, y no toca lo que ya estaba cargado.
  async function addBaseParts() {
    const merged = await invoke<Library>("merge_base_library", { library });
    const added = merged.parts.length - library.parts.length;
    // Además de sumar partes, completa datos vacíos de las que ya estaban (contacto, tapón, corriente…).
    const completed = added === 0 && JSON.stringify(merged) !== JSON.stringify(library);
    setLibrary(merged);
    setStatus(
      added > 0
        ? `Added ${added} standard parts (unverified — check each datasheet).`
        : completed
          ? "Filled in missing data of standard parts already in the library (unverified — check each datasheet)."
          : "Standard parts already in the library.",
    );
  }

  // El arnés guarda qué parte usa cada cosa: si se borra una en uso, queda sin sus datos.
  async function deletePart(subtypeKey: PartListKey, partId: number): Promise<boolean> {
    await flushLibraryEdits();
    const users = await invoke<string[]>("part_users", { partId });
    if (users.length > 0) {
      const sure = await ask(`${partLabel(library, partId)} is used by ${users.join(", and by ")}. Without it, their data is missing from checks, costs and sheets. Delete it anyway?`, {
        title: "Harness Designer",
        kind: "warning",
        okLabel: "Delete",
        cancelLabel: "Cancel",
      });
      if (!sure) return false;
    }
    setLibrary(removePart(library, subtypeKey, partId));
    return true;
  }

  function partById(partId: number): Part | undefined {
    return library.parts.find((p) => p.id === partId);
  }

  return (
    <>
      <section className="toolbar">
        <span className="file-name" title={filePath ? `${filePath} — changes are saved automatically` : undefined}>{filePath ? fileName(filePath) : "No library file"}</span>
        <SaveState inFile={!!filePath} saving={saving} error={saveError} />
        <button className="icon-button" onClick={() => void openLibrary()} title="Open another library…" aria-label="Open library file">
          <FolderIcon />
        </button>
        <button onClick={() => void saveLibraryAs()}>Save as…</button>
        <button onClick={() => void addBaseParts()} title="Deutsch DT/DTM/DTP housings with their contacts and sealing plugs, TE Superseal 1.5 housings, M22759/32 wire 26–12 AWG, Raychem DR-25 and ATUM heat-shrink. No prices.">
          Add standard parts
        </button>
        {status && <span className="status">{status}</span>}
      </section>

      <section className="tabs">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} disabled={t === tab}>{t}</button>
        ))}
      </section>

      {tab === "Connectors" && (
        <ConnectorDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} project={project} />
      )}
      {tab === "Devices" && (
        <DeviceDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "Contacts" && (
        <ContactDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "Seal plugs" && (
        <SealPlugDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "Wires" && (
        <WireDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "Splices" && (
        <SpliceDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "Components" && (
        <ComponentDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "Coverings" && (
        <CoveringDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "Boots" && (
        <AccessoryDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "T-molds" && (
        <TMoldDefsTab library={library} setLibrary={setLibrary} partById={partById} deletePart={deletePart} />
      )}
      {tab === "Color code" && <SignalTypesTab library={library} setLibrary={setLibrary} />}
    </>
  );
}
