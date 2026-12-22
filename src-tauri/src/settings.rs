//! Lo que la app recuerda entre sesiones, en `settings.json` dentro de la
//! carpeta de configuración del usuario (en Windows,
//! `%APPDATA%\com.martinbinaghi.arneses`): qué biblioteca abrir y los últimos
//! arneses abiertos (el primero se abre solo al iniciar), y cómo se dejó la ventana.
//!
//! La biblioteca de la primera vez es una copia de la que viene con el
//! instalador (`resources/default-library.db`, la del taller), en Documentos:
//! así se puede editar sin tocar la instalación (ver `default_library_path`).

use crate::window_size::WindowSize;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager};

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Settings {
    pub library_path: Option<String>,
    /// Los últimos arneses abiertos o guardados, el más reciente primero.
    #[serde(default)]
    pub recent_projects: Vec<String>,
    /// Cómo se dejó la ventana.
    #[serde(default)]
    pub window: Option<WindowSize>,
}

/// Cuántos arneses recientes se recuerdan.
const MAX_RECENT: usize = 5;

impl Settings {
    /// Pone el arnés primero en la lista de recientes (sin repetirlo).
    pub fn remember_project(&mut self, path: &str) {
        self.recent_projects.retain(|p| !same_file(p, path));
        self.recent_projects.insert(0, path.to_string());
        self.recent_projects.truncate(MAX_RECENT);
    }
}

/// La misma ruta escrita distinto: en Windows no importan las mayúsculas ni el
/// tipo de barra.
fn same_file(a: &str, b: &str) -> bool {
    if cfg!(windows) {
        let norm = |p: &str| p.replace('/', "\\").to_lowercase();
        norm(a) == norm(b)
    } else {
        a == b
    }
}

fn settings_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

/// Para leer al arrancar: sin archivo, o si no se puede leer, los valores por
/// defecto (no es un error que valga la pena mostrar).
pub fn load(app: &AppHandle) -> Settings {
    settings_file(app)
        .and_then(|f| read_file(&f))
        .unwrap_or_default()
}

/// La configuración del archivo. Sin archivo, o con uno que no se entiende,
/// los valores por defecto. Si existe pero no se puede leer (por ejemplo, otra
/// ventana del programa lo está escribiendo en ese momento), error: escribir
/// encima borraría lo que tiene.
fn read_file(file: &std::path::Path) -> Result<Settings, String> {
    match std::fs::read_to_string(file) {
        Ok(text) => Ok(serde_json::from_str(&text).unwrap_or_default()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(e) => Err(format!("couldn't read {}: {e}", file.display())),
    }
}

/// Se escribe a un temporal y se renombra: quien lo lea nunca ve un archivo a
/// medio escribir (pasó: una lectura en paralelo lo tomó por vacío).
pub fn save(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let text = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    let file = settings_file(app)?;
    let tmp = file.with_extension("json.tmp");
    std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &file).map_err(|e| e.to_string())
}

/// Cambia algo de la configuración sin pisar lo demás.
pub fn update(app: &AppHandle, change: impl FnOnce(&mut Settings)) -> Result<(), String> {
    let mut settings = read_file(&settings_file(app)?)?;
    change(&mut settings);
    save(app, &settings)
}

/// La biblioteca por defecto, en `Documentos\Harness Designer\library.db`: a la
/// vista para respaldarla, y fuera de la carpeta de datos de la app, que el
/// desinstalador puede borrar ("Delete the application data") junto con este
/// `settings.json`; así, sin configuración, se vuelve a abrir la misma. La
/// primera vez se copia la que trae el instalador (la del taller).
pub fn default_library_path(app: &AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .document_dir()
        .map_err(|e| e.to_string())?
        .join("Harness Designer");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("library.db");
    if !path.exists() {
        let bundled = bundled(app, "default-library.db")?;
        std::fs::copy(&bundled, &path)
            .map_err(|e| format!("Couldn't copy the default library: {e}"))?;
    }
    Ok(path.to_string_lossy().into_owned())
}

/// Un archivo de `src-tauri/resources/` (incluido en el instalador).
pub fn bundled(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    app.path()
        .resolve(format!("resources/{name}"), BaseDirectory::Resource)
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_projects_keep_the_last_five_without_repeating() {
        let mut s = Settings::default();
        for n in 1..=6 {
            s.remember_project(&format!("C:\\arneses\\{n}.harness.db"));
        }
        assert_eq!(s.recent_projects.len(), 5);
        assert_eq!(s.recent_projects[0], "C:\\arneses\\6.harness.db");
        // Volver a abrir uno lo sube al principio, aunque se escriba distinto.
        s.remember_project("c:/ARNESES/3.harness.db");
        assert_eq!(s.recent_projects[0], "c:/ARNESES/3.harness.db");
        assert_eq!(s.recent_projects.len(), 5);
        assert!(
            s.recent_projects
                .iter()
                .filter(|p| p.to_lowercase().contains("3.harness"))
                .count()
                == 1
        );
    }

    #[test]
    fn a_settings_file_that_cant_be_read_is_an_error_not_the_defaults() {
        let dir =
            std::env::temp_dir().join(format!("harness-test-{}-settings", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // Sin archivo: los valores por defecto.
        assert_eq!(
            read_file(&dir.join("settings.json")).unwrap(),
            Settings::default()
        );
        // Algo que no se puede leer como archivo (acá, una carpeta): error, así
        // `update` no lo pisa con los valores por defecto.
        assert!(read_file(&dir).is_err());
        // Un archivo que no se entiende: los valores por defecto.
        std::fs::write(dir.join("settings.json"), "{ roto").unwrap();
        assert_eq!(
            read_file(&dir.join("settings.json")).unwrap(),
            Settings::default()
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_old_settings_file_reads_with_no_recent_projects() {
        let s: Settings = serde_json::from_str(r#"{"library_path": "C:\\lib.db"}"#).unwrap();
        assert_eq!(s.library_path.as_deref(), Some("C:\\lib.db"));
        assert!(s.recent_projects.is_empty());
    }
}
