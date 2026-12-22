//! El archivo abierto (el arnés o la biblioteca) y cómo estaba la última vez que
//! este programa lo leyó o lo escribió. Si después lo cambió otro (otra PC con la
//! misma carpeta sincronizada, otra copia del programa), guardar encima borraría
//! ese trabajo sin avisar: antes de escribir se pregunta acá.

use std::path::Path;
use std::time::SystemTime;

#[derive(Debug)]
pub struct OpenFile {
    path: String,
    /// `None`: no estaba, o no se pudo leer.
    stamp: Option<Stamp>,
}

/// Lo que cambia cuando alguien escribe el archivo.
#[derive(Debug, PartialEq)]
struct Stamp {
    modified: SystemTime,
    len: u64,
}

fn stamp_of(path: &str) -> Option<Stamp> {
    let meta = std::fs::metadata(path).ok()?;
    Some(Stamp {
        modified: meta.modified().ok()?,
        len: meta.len(),
    })
}

impl OpenFile {
    /// El archivo como está ahora. Va después de cerrar la conexión que lo abrió
    /// o escribió: en Windows la fecha recién queda firme ahí.
    pub fn new(path: &str) -> Self {
        Self {
            path: path.to_string(),
            stamp: stamp_of(path),
        }
    }

    pub fn path(&self) -> &str {
        &self.path
    }

    pub fn exists(&self) -> bool {
        Path::new(&self.path).is_file()
    }

    /// Si lo escribió otro. Uno que ya no está no cuenta: no hay nada que pisar.
    pub fn changed_outside(&self) -> bool {
        self.exists() && stamp_of(&self.path) != self.stamp
    }

    /// Escribe en el archivo con `f` (que lo abre y lo cierra). Si antes ya lo
    /// había cambiado otro, lo sigue diciendo: `f` no lo leyó.
    pub fn write<R>(&mut self, f: impl FnOnce(&str) -> R) -> R {
        let changed = self.changed_outside();
        let result = f(&self.path);
        if !changed {
            self.stamp = stamp_of(&self.path);
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_write_from_outside_counts_as_a_change() {
        let path = std::env::temp_dir()
            .join(format!("harness-test-{}-open-file", std::process::id()))
            .to_string_lossy()
            .into_owned();
        let write = |text: &str| std::fs::write(&path, text).unwrap();
        write("one");
        let mut file = OpenFile::new(&path);
        assert!(!file.changed_outside());

        file.write(|_| write("two, longer"));
        assert!(!file.changed_outside());

        write("three, from another computer");
        assert!(file.changed_outside());
        // Escribir algo más (una foto) no lo da por visto.
        file.write(|_| write("four"));
        assert!(file.changed_outside());

        std::fs::remove_file(&path).unwrap();
        assert!(!file.exists());
        assert!(!file.changed_outside());
    }
}
