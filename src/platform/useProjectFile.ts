import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import type { ProjectData, ProjectStatus } from "../model/project";
import { commitDraft } from "./draftText";
import { fileName, isChosenPath, pickFileToOpen, pickFileToSave } from "./fileDialogs";
import { recentProjects, type RecentProject } from "./recentProjects";
import type { BackedState } from "./useBackedState";

/** Espejo de lib.rs SaveResult. */
type SaveResult = { kind: "saved"; renamed: ProjectData | null } | { kind: "changed_outside" };

/** El archivo del arnés abierto: abrir, empezar uno nuevo, guardar. Lo usan Topology, el botón de guardar y Ctrl+S. */
export interface ProjectFile {
  path: string;
  /** Lo último que se hizo ("Saved X"); los errores van a la barra de estado, que se ve en todas las pestañas. */
  status: string;
  /** Los otros arneses usados hace poco que siguen estando. */
  recent: RecentProject[];
  /** Cambia cada vez que se abre otro documento: lo que se miraba del anterior no vale. */
  opened: number;
  newProject: () => Promise<void>;
  /** Sin ruta, se elige en el explorador. */
  openProject: (path?: string) => Promise<void>;
  loadSample: () => Promise<void>;
  save: (saveAs?: boolean) => Promise<void>;
  /** El núcleo ya tiene este proyecto abierto (al iniciar): la pantalla lo muestra. */
  show: (project: ProjectData, path: string | null) => void;
  /** Si tiene cambios sin guardar, pregunta si se descartan; false = no seguir. */
  confirmDiscard: () => Promise<boolean>;
}

export function useProjectFile({ history, refreshStatus, onOpened, notify }: {
  history: BackedState<ProjectData | null>;
  refreshStatus: () => Promise<ProjectStatus>;
  /** Se abrió otro documento. */
  onOpened: () => void;
  /** Aviso en la barra de estado; "" lo saca. */
  notify: (message: string) => void;
}): ProjectFile {
  const [path, setPath] = useState("");
  const [status, setStatus] = useState("");
  const [opened, setOpened] = useState(0);
  const [recent, setRecent] = useState<RecentProject[]>([]);
  // Los últimos arneses (settings.json) cambian al abrir o guardar uno.
  useEffect(() => {
    recentProjects().then(setRecent, () => setRecent([]));
  }, [path]);

  const { reset, cancel, flush } = history;
  const show = useCallback(
    (project: ProjectData, projectPath: string | null) => {
      reset(project);
      void refreshStatus();
      setPath(projectPath ?? "");
      setOpened((n) => n + 1);
      onOpened();
    },
    [reset, refreshStatus, onOpened],
  );

  const confirmDiscard = useCallback(async () => {
    await flush();
    if (!(await refreshStatus()).unsaved) return true;
    return ask("The project has unsaved changes. Discard them?", { title: "Harness Designer", kind: "warning", okLabel: "Discard changes", cancelLabel: "Cancel" });
  }, [flush, refreshStatus]);

  async function newProject() {
    if (!(await confirmDiscard())) return;
    cancel();
    show(await invoke<ProjectData>("new_project"), null);
    setStatus("New project: name and code in the Inspector (click the project in the tree).");
  }

  async function openProject(recentPath?: string) {
    if (!(await confirmDiscard())) return;
    const picked = recentPath ?? (await pickFileToOpen("project"));
    if (!picked) return;
    cancel();
    try {
      show(await invoke<ProjectData>("open_project", { path: picked }), picked);
      setStatus(`Opened ${fileName(picked)}`);
    } catch (err) {
      setStatus(`Error opening file: ${err}`);
    }
  }

  // El arnés de ejemplo que trae el instalador, como proyecto sin guardar.
  async function loadSample() {
    if (!(await confirmDiscard())) return;
    cancel();
    try {
      const sample = await invoke<{ project: ProjectData; notice: string | null }>("sample_project");
      show(sample.project, null);
      setStatus(sample.notice ?? "Sample harness loaded (Save as… to keep a copy).");
    } catch (err) {
      setStatus(`Couldn't open the sample: ${err}`);
    }
  }

  // Guardar: al archivo abierto; si todavía no tiene (o es "Save as"), pregunta
  // dónde. Uno a la vez: Ctrl+S apretado dos veces no abre dos diálogos.
  const saving = useRef(false);
  async function save(saveAs = false) {
    if (!history.value || saving.current) return;
    saving.current = true;
    try {
      commitDraft();
      await flush();
      let target: string | null = path;
      if (saveAs || !isChosenPath(path)) {
        target = await pickFileToSave("project", `${history.value.project.harness_code || "project"}.harness.db`);
        if (!target) return;
      }
      const write = (overwrite: boolean) => invoke<SaveResult>("save_project", { path: target, overwrite });
      let result = await write(false);
      if (result.kind === "changed_outside") {
        const overwrite = await ask(
          `${fileName(target)} was changed by another computer or program since you opened it. Overwrite it with yours? To keep both, cancel and use Topology → Save as….`,
          { title: "Harness Designer", kind: "warning", okLabel: "Overwrite", cancelLabel: "Cancel" },
        );
        if (!overwrite) return;
        result = await write(true);
      }
      if (result.kind === "saved" && result.renamed) reset(result.renamed);
      await refreshStatus();
      setPath(target);
      setStatus(`Saved ${fileName(target)}`);
      notify("");
    } catch (err) {
      setStatus("");
      notify(`The harness wasn't saved: ${err}`);
    } finally {
      saving.current = false;
    }
  }

  return { path, status, recent: recent.filter((r) => r.exists && r.path !== path), opened, newProject, openProject, loadSample, save, show, confirmDiscard };
}
