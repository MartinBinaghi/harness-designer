mod base_library;
#[cfg(test)]
mod bundled;
mod calc;
mod checks;
mod contacts;
mod db;
#[cfg(test)]
mod demo;
mod gauge;
mod model;
mod open_file;
mod part_uses;
mod recovery;
mod revisions;
mod settings;
mod state;
mod topology;
mod undo;
mod window_size;

use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use model::{library::Library, project::ProjectData};
use open_file::OpenFile;
use state::{AppState, CalcResults, HistoryStatus, ProjectStatus};
use undo::History;

/// Biblioteca abierta y su archivo (donde se autoguarda).
#[derive(Serialize)]
struct OpenedLibrary {
    library: Library,
    path: String,
    /// Aviso para mostrar (ej. la biblioteca recordada no se pudo abrir).
    notice: Option<String>,
}

/// Abre un archivo de biblioteca y la deja como la actual (autoguardado ahí).
/// Con `remember`, además queda como la que se abre al iniciar el programa.
fn use_library_file(
    app: &AppHandle,
    state: &AppState,
    path: &str,
    remember: bool,
) -> Result<Library, String> {
    let conn = db::open_library(path)?;
    let library = model::library::load(&conn).map_err(|e| e.to_string())?;
    // Fotos de conectores borrados en una sesión anterior (en la sesión se
    // guardan, por si se deshace el borrado). Si no se pueden limpiar, se
    // limpian la próxima vez: no impide abrir.
    let _ = model::library::remove_orphan_images(&conn);
    drop(conn);
    *state.library.lock().unwrap() = History::new(library.clone());
    *state.library_file.lock().unwrap() = Some(OpenFile::new(path));
    *state.library_in_sync.lock().unwrap() = true;
    if remember {
        remember_library(app, path);
    }
    Ok(library)
}

/// Solo afecta qué se abre la próxima vez: si no se puede escribir la
/// configuración, se sigue trabajando igual.
fn remember_library(app: &AppHandle, path: &str) {
    let _ = settings::update(app, |s| s.library_path = Some(path.to_string()));
}

/// El arnés queda primero entre los recientes (y se abre solo la próxima vez).
/// Como la biblioteca, si no se puede escribir la configuración se sigue igual.
fn remember_project(app: &AppHandle, path: &str) {
    let _ = settings::update(app, |s| s.remember_project(path));
}

/// Un arnés reciente y si su archivo sigue estando.
#[derive(Serialize)]
struct RecentProject {
    path: String,
    exists: bool,
}

/// Los últimos arneses abiertos o guardados, el más reciente primero. Fuera
/// del hilo de la ventana: ver si un archivo de una carpeta de red está puede
/// tardar.
#[tauri::command]
async fn recent_projects(app: AppHandle) -> Vec<RecentProject> {
    settings::load(&app)
        .recent_projects
        .into_iter()
        .map(|path| RecentProject {
            exists: std::path::Path::new(&path).is_file(),
            path,
        })
        .collect()
}

/// Al abrir el programa: la última biblioteca usada o, la primera vez, la que
/// trae el instalador. Si la recordada no se puede abrir (ej. un pendrive que
/// no está), se abre la de fábrica sin olvidar la recordada.
#[tauri::command]
fn startup_library(app: AppHandle, state: State<AppState>) -> Result<OpenedLibrary, String> {
    // Ya hay una abierta (la ventana se recargó, o el arranque se pidió dos
    // veces): se devuelve esa, que es la de verdad, sin volver a abrir nada.
    if let Some(path) = state.library_path() {
        let library = state.library.lock().unwrap().get().clone();
        return Ok(OpenedLibrary {
            library,
            path,
            notice: None,
        });
    }
    let mut notice = None;
    let mut opened = None;
    if let Some(path) = settings::load(&app).library_path {
        match use_library_file(&app, &state, &path, true) {
            Ok(library) => opened = Some((library, path)),
            Err(e) => {
                notice = Some(format!(
                    "Couldn't open the last library ({path}): {e}. Opened the default one for now."
                ))
            }
        }
    }
    let (library, path) = match opened {
        Some(opened) => opened,
        None => {
            let path = settings::default_library_path(&app)?;
            (
                use_library_file(&app, &state, &path, notice.is_none())?,
                path,
            )
        }
    };
    let (library, added) = add_new_base_parts(&state, library);
    let notice = [notice, added].into_iter().flatten().collect::<Vec<_>>();
    Ok(OpenedLibrary {
        library,
        path,
        notice: (!notice.is_empty()).then(|| notice.join(" ")),
    })
}

/// Al abrir el programa: las partes de la biblioteca base que esta biblioteca
/// nunca recibió (las nuevas de una actualización) se suman solas, como una
/// edición que se puede deshacer. Deshacer saca las partes pero las deja
/// anotadas como recibidas: no vuelven a sumarse la próxima vez. Devuelve la
/// biblioteca y el aviso de qué se sumó.
fn add_new_base_parts(state: &AppState, before: Library) -> (Library, Option<String>) {
    let (after, added) = base_library::add_new_base_parts(&before);
    if after == before {
        return (before, None);
    }
    let received_only = Library {
        base_parts_received: after.base_parts_received.clone(),
        ..before.clone()
    };
    let mut history = state.library.lock().unwrap();
    *history = History::new(received_only);
    if !added.is_empty() {
        history.edit(after.clone());
    }
    let save_error = autosave(state, &before, &after);
    drop(history);
    let mut notice = match added.len() {
        0 => String::new(),
        n => {
            // Por su nombre, que es como se las busca.
            let name = |number: &String| {
                let part = after.parts.iter().find(|p| p.part_number == *number);
                part.map_or_else(|| number.clone(), |p| p.label())
            };
            let shown = added
                .iter()
                .take(5)
                .map(name)
                .collect::<Vec<_>>()
                .join(", ");
            let more = if n > 5 {
                format!(" and {} more", n - 5)
            } else {
                String::new()
            };
            format!(
                "Added {n} new standard part{} to the library: {shown}{more} (unverified — check each datasheet; to remove them, Ctrl+Z in Library).",
                if n == 1 { "" } else { "s" }
            )
        }
    };
    if let Some(error) = save_error {
        notice = format!("{notice} {error}").trim().to_string();
    }
    (after, (!notice.is_empty()).then_some(notice))
}

#[tauri::command]
fn open_library(path: String, app: AppHandle, state: State<AppState>) -> Result<Library, String> {
    use_library_file(&app, &state, &path, true)
}

/// "Guardar como": copia la biblioteca (con sus fotos) a otro archivo, que pasa
/// a ser el actual.
#[tauri::command]
fn save_library(path: String, app: AppHandle, state: State<AppState>) -> Result<(), String> {
    let history = state.library.lock().unwrap();
    let mut target = db::library_for_saving(&path)?;
    model::library::save(&mut target, history.get()).map_err(|e| e.to_string())?;
    if let Some(current) = state.library_path().filter(|c| *c != path) {
        let source = db::open_library(&current)?;
        model::library::copy_images(&source, &mut target)
            .map_err(|e| format!("The library was saved, but not its connector photos: {e}"))?;
    }
    drop(target);
    *state.library_file.lock().unwrap() = Some(OpenFile::new(&path));
    *state.library_in_sync.lock().unwrap() = true;
    remember_library(&app, &path);
    Ok(())
}

/// Resultado de un cambio en la biblioteca: la biblioteca (siempre, aunque
/// no se haya podido guardar) y, si el autoguardado falló, por qué.
#[derive(Serialize)]
struct LibraryChange {
    library: Library,
    save_error: Option<String>,
}

/// Autoguardado: cada cambio de la biblioteca va derecho a su archivo, y solo
/// lo que cambió entre `before` y `after` (las partes tocadas). Si el archivo
/// no estaba al día (falló un guardado anterior, o ya no está), se escribe
/// entero. Uno que cambió otra computadora o programa no se pisa. Devuelve el
/// error para mostrar, si hubo.
fn autosave(state: &AppState, before: &Library, after: &Library) -> Option<String> {
    let mut guard = state.library_file.lock().unwrap();
    let file = guard.as_mut()?;
    let mut in_sync = state.library_in_sync.lock().unwrap();
    let result = if file.changed_outside() {
        Err("another computer or program changed that file. Open it again to use that version, or \"Save as…\" over it to keep yours".to_string())
    } else {
        let only_changes = *in_sync && file.exists();
        file.write(|path| {
            let mut conn = db::library_for_saving(path)?;
            if only_changes {
                let changes = model::library::changes(before, after);
                model::library::save_changes(&mut conn, after, &changes)
            } else {
                model::library::save(&mut conn, after)
            }
            .map_err(|e| e.to_string())
        })
    };
    *in_sync = result.is_ok();
    let path = file.path();
    result
        .err()
        .map(|e| format!("Library changes aren't being saved to {path}: {e}"))
}

/// Deshacer/rehacer de la biblioteca: guarda el paso y devuelve el estado.
fn library_step(state: &AppState, undo: bool) -> LibraryChange {
    let mut history = state.library.lock().unwrap();
    let moved = if undo { history.undo() } else { history.redo() };
    let before = if undo {
        history.redo_target()
    } else {
        history.undo_target()
    };
    let save_error = match (moved, before) {
        (true, Some(before)) => autosave(state, before, history.get()),
        _ => None,
    };
    LibraryChange {
        library: history.get().clone(),
        save_error,
    }
}

#[tauri::command]
fn open_project(
    path: String,
    app: AppHandle,
    state: State<AppState>,
) -> Result<ProjectData, String> {
    let project = read_project(&path)?;
    *state.project.lock().unwrap() = Some(History::new(project.clone()));
    remember_project(&app, &path);
    *state.project_file.lock().unwrap() = Some(OpenFile::new(&path));
    Ok(project)
}

/// Lo que hay en un archivo de arnés (que queda cerrado).
fn read_project(path: &str) -> Result<ProjectData, String> {
    let conn = db::open_project(path)?;
    model::project::load(&conn).map_err(|e| e.to_string())
}

/// Al abrir el programa: el último arnés abierto o guardado, solo si todavía
/// no hay ninguno abierto (si se abrió o creó otro mientras tanto, no se pisa).
/// `true` si lo abrió; error con el aviso si su archivo no está o no se pudo
/// abrir.
#[tauri::command]
async fn open_last_project(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let Some(path) = settings::load(&app).recent_projects.into_iter().next() else {
        return Ok(false);
    };
    if !std::path::Path::new(&path).is_file() {
        return Err(format!(
            "The last harness isn't there anymore ({path}): open it from its new place."
        ));
    }
    let mut guard = state.project.lock().unwrap();
    if guard.is_some() {
        return Ok(false);
    }
    let opened =
        read_project(&path).map_err(|e| format!("Couldn't open the last harness ({path}): {e}"))?;
    *guard = Some(History::new(opened));
    *state.project_file.lock().unwrap() = Some(OpenFile::new(&path));
    Ok(true)
}

/// El proyecto que tiene el núcleo y su archivo: si la ventana se recarga, la
/// pantalla lo recupera de acá (no se pierde lo que no se guardó).
#[derive(Serialize)]
struct CurrentProject {
    project: ProjectData,
    path: Option<String>,
}

#[tauri::command]
fn current_project(state: State<AppState>) -> Option<CurrentProject> {
    let guard = state.project.lock().unwrap();
    let project = guard.as_ref()?.get().clone();
    Some(CurrentProject {
        project,
        path: state.project_path(),
    })
}

/// Qué pasó al guardar.
#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum SaveResult {
    /// Guardado. `renamed`: el arnés, si al guardarlo tomó el nombre del archivo.
    Saved { renamed: Option<Box<ProjectData>> },
    /// No se guardó: el archivo lo cambió otra computadora o programa desde que se
    /// abrió. La pantalla pregunta y, si se quiere pisar, guarda con `overwrite`.
    ChangedOutside,
}

#[tauri::command]
fn save_project(
    path: String,
    overwrite: bool,
    app: AppHandle,
    state: State<AppState>,
) -> Result<SaveResult, String> {
    let mut guard = state.project.lock().unwrap();
    let history = guard.as_mut().ok_or("no hay proyecto cargado")?;
    if !overwrite && changed_outside(&state, &path) {
        return Ok(SaveResult::ChangedOutside);
    }
    check_savable(history.get())?;
    let mut renamed = None;
    if history.get().project.name == model::project::NEW_HARNESS_NAME {
        let mut next = history.get().clone();
        next.project.name = harness_name(&path);
        history.edit(next.clone());
        renamed = Some(Box::new(next));
    }
    save_to(&app, &state, history, &path)?;
    Ok(SaveResult::Saved { renamed })
}

/// El nombre que toma un arnés nuevo: el de su archivo, sin ".harness.db".
fn harness_name(path: &str) -> String {
    let name = std::path::Path::new(path)
        .file_stem()
        .map_or_else(String::new, |s| s.to_string_lossy().into_owned());
    name.strip_suffix(".harness").unwrap_or(&name).to_string()
}

/// Si guardar en `path` pisaría lo que otro escribió en el arnés abierto.
fn changed_outside(state: &AppState, path: &str) -> bool {
    let file = state.project_file.lock().unwrap();
    file.as_ref()
        .is_some_and(|f| f.path() == path && f.changed_outside())
}

/// Un proyecto con referencias colgadas no se guarda (Checks lo muestra como error).
fn check_savable(project: &ProjectData) -> Result<(), String> {
    let dangling = model::project::dangling_references(project);
    if dangling.is_empty() {
        return Ok(());
    }
    let list: Vec<String> = dangling.into_iter().map(|d| d.message).collect();
    Err(format!(
        "the project has broken references (see Checks): {}",
        list.join("; ")
    ))
}

/// Guarda el proyecto del historial en `path`, que pasa a ser su archivo.
fn save_to(
    app: &AppHandle,
    state: &AppState,
    history: &mut History<ProjectData>,
    path: &str,
) -> Result<(), String> {
    check_savable(history.get())?;
    // Lo que había en el archivo queda como "<archivo>.bak" (una versión atrás),
    // por si se guardó algo que no se quería.
    if std::path::Path::new(path).is_file() {
        std::fs::copy(path, format!("{path}.bak"))
            .map_err(|e| format!("couldn't make the backup copy before saving: {e}"))?;
    }
    let mut conn = db::project_for_saving(path)?;
    model::project::save(&mut conn, history.get()).map_err(|e| e.to_string())?;
    // "Save as" a otro archivo: las revisiones congeladas viajan con el arnés.
    let previous = state.project_path();
    if previous.as_deref() != Some(path) {
        let source = match previous.filter(|p| std::path::Path::new(p).is_file()) {
            Some(p) => Some(db::open_project(&p)?),
            None => None,
        };
        revisions::replace_all(source.as_ref(), &mut conn)
            .map_err(|e| format!("the harness was written, but not its revisions: {e}"))?;
    }
    drop(conn);
    history.mark_saved();
    *state.project_file.lock().unwrap() = Some(OpenFile::new(path));
    remember_project(app, path);
    recovery::discard(app);
    Ok(())
}

/// Archivo del proyecto abierto, para las revisiones (viven adentro).
fn revisions_file(state: &AppState) -> Result<String, String> {
    state
        .project_path()
        .filter(|p| std::path::Path::new(p).is_file())
        .ok_or_else(|| {
            "Save the harness to a file first: its revisions are kept inside it.".to_string()
        })
}

/// Las revisiones congeladas del archivo abierto (ninguna si todavía no tiene archivo).
#[tauri::command]
fn list_revisions(state: State<AppState>) -> Result<Vec<revisions::RevisionInfo>, String> {
    match revisions_file(&state) {
        Ok(path) => revisions::list(&db::open_project(&path)?),
        Err(_) => Ok(Vec::new()),
    }
}

/// Congela el arnés como la revisión `label`: su campo "revisión" pasa a ese
/// nombre, se guarda (si tenía cambios, también) y la copia queda en el archivo.
/// Devuelve el proyecto (cambió su revisión).
#[tauri::command]
fn freeze_revision(
    label: String,
    notes: String,
    app: AppHandle,
    state: State<AppState>,
) -> Result<ProjectData, String> {
    let label = label.trim().to_string();
    if label.is_empty() {
        return Err("the revision needs a name (A, B, 2…)".into());
    }
    let path = revisions_file(&state)?;
    if changed_outside(&state, &path) {
        return Err("another computer or program changed the harness file since you opened it. Save the harness first (it asks which version to keep)".into());
    }
    if revisions::label_taken(&db::open_project(&path)?, &label)? {
        return Err(format!("there's already a revision {label} in this file"));
    }
    let mut guard = state.project.lock().unwrap();
    let history = guard.as_mut().ok_or("no hay proyecto cargado")?;
    // Antes de tocar el proyecto: si no se puede guardar, no queda el cambio de revisión a medias.
    check_savable(history.get())?;
    if history.get().project.revision.as_deref() != Some(label.as_str()) {
        let mut next = history.get().clone();
        next.project.revision = Some(label.clone());
        history.edit(next);
    }
    save_to(&app, &state, history, &path)?;
    write_revisions(&state, |conn| {
        revisions::freeze(conn, &label, &notes, history.get())
    })?;
    Ok(history.get().clone())
}

/// Escribe en las revisiones del archivo abierto (ver `OpenFile::write`).
fn write_revisions<R>(
    state: &AppState,
    f: impl FnOnce(&rusqlite::Connection) -> Result<R, String>,
) -> Result<R, String> {
    revisions_file(state)?;
    let mut guard = state.project_file.lock().unwrap();
    let file = guard.as_mut().ok_or("no project open")?;
    file.write(|path| f(&db::open_project(path)?))
}

/// El arnés tal como quedó en una revisión (para comparar).
#[tauri::command]
fn revision_project(id: i64, state: State<AppState>) -> Result<ProjectData, String> {
    revisions::load(&db::open_project(&revisions_file(&state)?)?, id)
}

/// Una revisión como archivo de proyecto suelto (para mandarla).
#[tauri::command]
fn export_revision(id: i64, path: String, state: State<AppState>) -> Result<(), String> {
    let file = revisions_file(&state)?;
    if std::path::Path::new(&path) == std::path::Path::new(&file) {
        return Err("choose another file: that one is the open harness".into());
    }
    let (_, bytes) = revisions::snapshot(&db::open_project(&file)?, id)?;
    std::fs::write(&path, bytes).map_err(|e| format!("Couldn't write {path}: {e}"))
}

#[tauri::command]
fn delete_revision(id: i64, state: State<AppState>) -> Result<(), String> {
    write_revisions(&state, |conn| revisions::delete(conn, id))
}

/// Otro arnés, solo para comparar: el archivo no se toca (ni se migra).
#[tauri::command]
fn read_other_project(path: String) -> Result<ProjectData, String> {
    model::project::load(&db::read_project_file(&path)?).map_err(|e| e.to_string())
}

/// Lo que dejó sin guardar una sesión que terminó de golpe (ver `recovery.rs`).
#[derive(Serialize)]
struct PendingRecovery {
    name: String,
    path: Option<String>,
    saved_at_ms: u64,
}

#[tauri::command]
fn pending_recovery(app: AppHandle) -> Option<PendingRecovery> {
    recovery::pending(&app).map(|r| PendingRecovery {
        name: r.project.project.name,
        path: r.path,
        saved_at_ms: r.saved_at_ms,
    })
}

/// Abre la copia de recuperación como el proyecto actual, con cambios sin guardar
/// respecto de su archivo: deshacer vuelve a lo que está en el archivo.
#[tauri::command]
fn recover_project(app: AppHandle, state: State<AppState>) -> Result<CurrentProject, String> {
    let r = recovery::pending(&app).ok_or("there's nothing to recover")?;
    let in_file = r.path.as_deref().and_then(|p| read_project(p).ok());
    let mut history = History::new(in_file.unwrap_or_else(ProjectData::empty));
    history.edit(r.project.clone());
    *state.project.lock().unwrap() = Some(history);
    *state.project_file.lock().unwrap() = r.path.as_deref().map(OpenFile::new);
    recovery::adopt();
    Ok(CurrentProject {
        project: r.project,
        path: r.path,
    })
}

#[tauri::command]
fn discard_recovery(app: AppHandle) {
    recovery::discard(&app);
}

#[tauri::command]
fn new_project(state: State<AppState>) -> ProjectData {
    let project = ProjectData::empty();
    *state.project.lock().unwrap() = Some(History::new(project.clone()));
    *state.project_file.lock().unwrap() = None;
    project
}

#[derive(Serialize)]
struct SampleProject {
    project: ProjectData,
    notice: Option<String>,
}

/// El arnés de ejemplo que trae el instalador, como proyecto sin guardar (el
/// original no se toca). Está hecho con la biblioteca por defecto: con otra,
/// sus partes pueden no coincidir, y se avisa.
#[tauri::command]
fn sample_project(app: AppHandle, state: State<AppState>) -> Result<SampleProject, String> {
    let path = settings::bundled(&app, "sample-project.db")?;
    let conn = db::open_bundled_project(&path.to_string_lossy())?;
    let project = model::project::load(&conn).map_err(|e| e.to_string())?;
    *state.project.lock().unwrap() = Some(History::new(project.clone()));
    *state.project_file.lock().unwrap() = None;
    let default = settings::default_library_path(&app).ok();
    let notice = (state.library_path() != default)
        .then(|| "The sample was made with the default library: with another library its parts may not match.".to_string());
    Ok(SampleProject { project, notice })
}

/// Una edición del proyecto (la pantalla ya la tiene: no se devuelve de vuelta).
#[tauri::command]
fn edit_project(project: ProjectData, state: State<AppState>) -> Result<(), String> {
    let mut guard = state.project.lock().unwrap();
    let history = guard.as_mut().ok_or("no hay proyecto cargado")?;
    history.edit(project);
    Ok(())
}

/// Una edición de la biblioteca, guardada sola en su archivo. Devuelve el error
/// de guardado, si hubo (la biblioteca no se devuelve: la pantalla ya la tiene).
#[tauri::command]
fn edit_library(library: Library, state: State<AppState>) -> Option<String> {
    let mut history = state.library.lock().unwrap();
    history.edit(library);
    let before = history
        .undo_target()
        .expect("una edición deja el estado anterior para deshacer");
    autosave(&state, before, history.get())
}

#[tauri::command]
fn undo_project(state: State<AppState>) -> Result<ProjectData, String> {
    let mut guard = state.project.lock().unwrap();
    let history = guard.as_mut().ok_or("no hay proyecto cargado")?;
    history.undo();
    Ok(history.get().clone())
}

#[tauri::command]
fn redo_project(state: State<AppState>) -> Result<ProjectData, String> {
    let mut guard = state.project.lock().unwrap();
    let history = guard.as_mut().ok_or("no hay proyecto cargado")?;
    history.redo();
    Ok(history.get().clone())
}

#[tauri::command]
fn undo_library(state: State<AppState>) -> LibraryChange {
    library_step(&state, true)
}

#[tauri::command]
fn redo_library(state: State<AppState>) -> LibraryChange {
    library_step(&state, false)
}

#[tauri::command]
fn project_status(state: State<AppState>) -> ProjectStatus {
    match state.project.lock().unwrap().as_ref() {
        Some(history) => ProjectStatus {
            loaded: true,
            can_undo: history.can_undo(),
            can_redo: history.can_redo(),
            unsaved: history.unsaved(),
            revision: history.revision(),
        },
        None => ProjectStatus {
            loaded: false,
            can_undo: false,
            can_redo: false,
            unsaved: false,
            revision: 0,
        },
    }
}

#[tauri::command]
fn library_status(state: State<AppState>) -> HistoryStatus {
    let history = state.library.lock().unwrap();
    HistoryStatus {
        can_undo: history.can_undo(),
        can_redo: history.can_redo(),
        revision: history.revision(),
    }
}

// Consultas y cálculos: leen el proyecto y la biblioteca del estado (la copia
// de verdad), no los reciben en cada pedido. La pantalla los vuelve a pedir
// cuando cambia la revisión (ver `ProjectStatus::revision`).

/// Lo que se hace con el proyecto abierto (error si no hay ninguno).
fn with_project<R>(state: &AppState, f: impl FnOnce(&ProjectData) -> R) -> Result<R, String> {
    let guard = state.project.lock().unwrap();
    let history = guard.as_ref().ok_or("no project open")?;
    Ok(f(history.get()))
}

#[tauri::command]
fn wire_route(
    wire_id: i64,
    state: State<AppState>,
) -> Result<Option<Vec<topology::RouteLeg>>, String> {
    with_project(&state, |p| topology::wire_route(p, wire_id))
}

#[tauri::command]
fn wire_net(wire_id: i64, state: State<AppState>) -> Result<Vec<i64>, String> {
    with_project(&state, |p| topology::net_of_wire(p, wire_id))
}

/// Distancia acumulada desde un nodo a cada nodo alcanzable (mm). Las claves
/// de un HashMap<i64, _> se serializan como texto en JSON.
#[tauri::command]
fn node_distances(
    from_node_id: i64,
    state: State<AppState>,
) -> Result<std::collections::HashMap<i64, f64>, String> {
    with_project(&state, |p| topology::distances_from_node(p, from_node_id))
}

/// La biblioteca recibida + las partes de la biblioteca base que le faltan.
/// No toca AppState: el frontend lo aplica como una edición (con su undo).
#[tauri::command]
fn merge_base_library(library: Library) -> Library {
    base_library::merge_base_library(&library)
}

/// Costos y chequeos del proyecto abierto con la biblioteca abierta, de una
/// sola pasada (comparten la memoria de recorridos y diámetros). Se guardan
/// por revisión: varias pantallas pidiendo lo mismo no recalculan.
#[tauri::command]
fn calc_results(state: State<AppState>) -> Result<CalcResults, String> {
    // Orden de los candados: proyecto, biblioteca, cálculo (igual en todo el programa).
    let project = state.project.lock().unwrap();
    let project = project.as_ref().ok_or("no project open")?;
    let library = state.library.lock().unwrap();
    let key = (project.revision(), library.revision());
    let mut cached = state.calc.lock().unwrap();
    if let Some((k, results)) = cached.as_ref() {
        if *k == key {
            return Ok(results.clone());
        }
    }
    // Las cuentas, sobre el arnés como se arma: sin los conectores ocultos ni lo
    // que solo existe por ellos (`model/project/built.rs`).
    let hidden = model::project::hidden(project.get());
    let built = model::project::as_built(project.get(), &hidden);
    let results = calc::with_cache(|| CalcResults {
        report: calc::compute_cost_report(&built, library.get()),
        findings: checks::run_checks_as_built(project.get(), &built, library.get()),
        destinations: topology::pin_destinations(&built),
        gauges: contacts::gauge_facts(library.get()),
        electrical: calc::electrical_report(&built, library.get()),
        hidden,
    });
    *cached = Some((key, results.clone()));
    Ok(results)
}

/// Quiénes usan una parte de la biblioteca (el arnés abierto, o conectores de la
/// biblioteca): la pantalla pregunta antes de borrarla. Vacío si nadie.
#[tauri::command]
fn part_users(part_id: i64, state: State<AppState>) -> Vec<String> {
    let project = state.project.lock().unwrap();
    let library = state.library.lock().unwrap();
    part_uses::users_of(
        project.as_ref().map(|history| history.get()),
        library.get(),
        part_id,
    )
}

// --- Fotos de los conectores --------------------------------------------------
// Viven en el archivo de la biblioteca, aparte de las fichas (ver library.sql):
// la pantalla pide la lista y cada foto cuando la muestra, y cargar o sacar una
// foto se escribe directo (como un adjunto: no entra en deshacer).

/// Tamaño máximo de una foto ya achicada (800 px WebP pesa ~50–150 kB): un
/// límite para que un dato roto o malicioso no infle la biblioteca.
const MAX_IMAGE_CHARS: usize = 3_000_000;

fn library_file(state: &AppState) -> Result<String, String> {
    state
        .library_path()
        .ok_or_else(|| "no library open".to_string())
}

fn check_view(view: &str) -> Result<(), String> {
    if model::library::IMAGE_VIEWS.contains(&view) {
        Ok(())
    } else {
        Err(format!("unknown connector view: {view}"))
    }
}

/// Qué fotos hay: parte -> vistas.
#[tauri::command]
fn connector_image_index(
    state: State<AppState>,
) -> Result<std::collections::BTreeMap<i64, Vec<String>>, String> {
    let conn = db::open_library(&library_file(&state)?)?;
    model::library::image_index(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn connector_image(
    part_id: i64,
    view: String,
    state: State<AppState>,
) -> Result<Option<String>, String> {
    check_view(&view)?;
    let conn = db::open_library(&library_file(&state)?)?;
    model::library::image(&conn, part_id, &view).map_err(|e| e.to_string())
}

/// Pone o saca (`data: null`) una foto. Solo imágenes en data URL (se muestran
/// en `<img src>`: nada de otros esquemas), de un conector que existe.
#[tauri::command]
fn set_connector_image(
    part_id: i64,
    view: String,
    data: Option<String>,
    state: State<AppState>,
) -> Result<(), String> {
    check_view(&view)?;
    if let Some(data) = &data {
        let is_image =
            data.starts_with("data:image/") && data[..data.len().min(64)].contains(";base64,");
        if !is_image {
            return Err("that file isn't an image".into());
        }
        if data.len() > MAX_IMAGE_CHARS {
            return Err("the image is too big".into());
        }
    }
    if !state
        .library
        .lock()
        .unwrap()
        .get()
        .connector_defs
        .iter()
        .any(|d| d.part_id == part_id)
    {
        return Err(format!(
            "part #{part_id} isn't a connector of the open library"
        ));
    }
    let mut guard = state.library_file.lock().unwrap();
    let file = guard.as_mut().ok_or("no library open")?;
    file.write(|path| {
        let conn = db::open_library(path)?;
        model::library::set_image(&conn, part_id, &view, data.as_deref()).map_err(|e| e.to_string())
    })
}

/// Guarda un texto exportado (ej. la lista de etiquetas en CSV) en la ruta
/// que el usuario eligió en el diálogo de guardar.
#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(&path, contents).map_err(|e| format!("Couldn't write {path}: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Primero de todos (lo pide el plugin): abrir el programa otra vez trae
        // adelante la ventana que ya está. Dos a la vez abrían el mismo arnés y la
        // misma biblioteca, y la que guardaba última pisaba a la otra.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            startup_library,
            recent_projects,
            open_last_project,
            current_project,
            pending_recovery,
            recover_project,
            discard_recovery,
            open_library,
            save_library,
            open_project,
            save_project,
            list_revisions,
            freeze_revision,
            revision_project,
            export_revision,
            delete_revision,
            read_other_project,
            new_project,
            sample_project,
            edit_project,
            edit_library,
            undo_project,
            redo_project,
            undo_library,
            redo_library,
            project_status,
            library_status,
            wire_route,
            wire_net,
            node_distances,
            merge_base_library,
            calc_results,
            part_users,
            connector_image_index,
            connector_image,
            set_connector_image,
            write_text_file
        ])
        .setup(|app| {
            recovery::start(app.handle().clone());
            if let Some(window) = app.get_webview_window("main") {
                window_size::restore(app.handle(), &window);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                window_size::remember(window);
            }
        })
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                recovery::on_exit(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opening_adds_a_new_standard_part_and_undo_keeps_it_out_for_good() {
        let path = std::env::temp_dir()
            .join(format!(
                "harness-test-{}-startup-library.db",
                std::process::id()
            ))
            .to_string_lossy()
            .into_owned();
        let _ = std::fs::remove_file(&path);
        // Una biblioteca con toda la base menos el DT06-2S, que no recibió nunca
        // (como una parte nueva de esta versión).
        let mut library = base_library::merge_base_library(&Library::default());
        let gone = library
            .parts
            .iter()
            .find(|p| p.part_number == "DT06-2S")
            .unwrap()
            .id;
        library.parts.retain(|p| p.id != gone);
        library.connector_defs.retain(|d| d.part_id != gone);
        for d in &mut library.connector_defs {
            if d.counterpart_id == Some(gone) {
                d.counterpart_id = None;
            }
        }
        library.base_parts_received.retain(|n| n != "DT06-2S");
        let mut conn = db::library_for_saving(&path).unwrap();
        model::library::save(&mut conn, &library).unwrap();
        drop(conn);

        let state = AppState::default();
        *state.library_file.lock().unwrap() = Some(OpenFile::new(&path));
        *state.library_in_sync.lock().unwrap() = true;
        let (opened, notice) = add_new_base_parts(&state, library.clone());
        assert!(notice
            .unwrap()
            .starts_with("Added 1 new standard part to the library: DT 2-way female"));
        let on_file = |p: &str| {
            let conn = db::open_library(p).unwrap();
            model::library::load(&conn).unwrap()
        };
        assert_eq!(on_file(&path), opened);

        // Deshacer la saca del archivo, pero queda anotada como recibida.
        let undone = library_step(&state, true);
        assert_eq!(undone.save_error, None);
        let file = on_file(&path);
        assert!(!file.parts.iter().any(|p| p.part_number == "DT06-2S"));
        assert!(file.base_parts_received.iter().any(|n| n == "DT06-2S"));

        // La próxima vez que se abre el programa no vuelve.
        let state = AppState::default();
        *state.library_file.lock().unwrap() = Some(OpenFile::new(&path));
        *state.library_in_sync.lock().unwrap() = true;
        let (again, notice) = add_new_base_parts(&state, file.clone());
        assert_eq!((again, notice), (file, None));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn autosave_doesnt_overwrite_another_computers_changes_and_rewrites_a_missing_file_whole() {
        let path = std::env::temp_dir()
            .join(format!("harness-test-{}-autosave.db", std::process::id()))
            .to_string_lossy()
            .into_owned();
        let _ = std::fs::remove_file(&path);
        let save = |library: &Library| {
            let mut conn = db::library_for_saving(&path).unwrap();
            model::library::save(&mut conn, library).unwrap();
        };
        let on_file = || model::library::load(&db::open_library(&path).unwrap()).unwrap();
        let named = |library: &Library, name: &str| {
            let mut next = library.clone();
            next.parts[0].name = Some(name.into());
            next
        };
        let before = base_library::merge_base_library(&Library::default());
        save(&before);
        let state = AppState::default();
        *state.library_file.lock().unwrap() = Some(OpenFile::new(&path));
        *state.library_in_sync.lock().unwrap() = true;

        let mine = named(&before, "Mine");
        assert_eq!(autosave(&state, &before, &mine), None);
        assert_eq!(on_file(), mine);

        // Otra computadora (o programa) escribe el mismo archivo.
        let mut theirs = named(&before, "Theirs");
        theirs
            .parts
            .iter_mut()
            .for_each(|p| p.price_usd = Some(1.0));
        std::thread::sleep(std::time::Duration::from_millis(20));
        save(&theirs);
        let error = autosave(&state, &mine, &named(&mine, "Mine again")).unwrap();
        assert!(error.contains("another computer"), "{error}");
        assert_eq!(on_file(), theirs);

        // Si el archivo ya no está, se escribe entero, no solo lo que cambió.
        std::fs::remove_file(&path).unwrap();
        assert_eq!(autosave(&state, &mine, &before), None);
        assert_eq!(on_file(), before);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn a_new_harness_takes_the_name_of_its_file() {
        assert_eq!(harness_name("C:/arneses/MOT-01.harness.db"), "MOT-01");
        assert_eq!(harness_name("C:/arneses/motor.db"), "motor");
    }
}
