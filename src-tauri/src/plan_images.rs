//! Las imágenes de los planos de autos (`model/plan.rs`), en la tabla
//! `plan_images` de las bibliotecas y de los arneses.
//!
//! El plano se elige y se cambia como cualquier otra edición (con deshacer), pero
//! la imagen no viaja con cada una: el núcleo tiene en memoria todas las que se
//! vieron en la sesión, cada una con una clave que sale de su contenido, y al
//! guardar un archivo deja adentro solo las que ese archivo usa.

use rusqlite::{params, Connection};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::Mutex;

/// Un plano de 3000 px de ancho en WebP pesa ~100–600 kB: un límite para que un
/// dato roto o malicioso no infle los archivos.
const MAX_CHARS: usize = 8_000_000;

/// La clave de una imagen, si es una que el programa puede mostrar.
fn checked_id(data: &str) -> Result<String, String> {
    let image = ["webp", "png", "jpeg"]
        .iter()
        .any(|kind| data.starts_with(&format!("data:image/{kind};base64,")));
    if !image {
        return Err("that file isn't an image".into());
    }
    if data.len() > MAX_CHARS {
        return Err("the image is too big".into());
    }
    Ok(format!("{:x}", Sha256::digest(data.as_bytes())))
}

/// Imágenes (data URL) por su clave.
#[derive(Default)]
pub struct PlanImages(Mutex<HashMap<String, String>>);

impl PlanImages {
    /// Suma una imagen y devuelve su clave. Solo los formatos que la pantalla
    /// genera: nada que pueda traer un programa adentro (SVG).
    pub fn add(&self, data: String) -> Result<String, String> {
        let id = checked_id(&data)?;
        self.0.lock().unwrap().insert(id.clone(), data);
        Ok(id)
    }

    pub fn get(&self, id: &str) -> Option<String> {
        self.0.lock().unwrap().get(id).cloned()
    }

    /// Las que trae un archivo que se abre. Puede venir de otra persona: pasan el
    /// mismo control que una que se carga, y una que no es la de su clave no entra
    /// (la pantalla la muestra tal cual, y podría reemplazar a la de otro plano).
    pub fn read(&self, conn: &Connection) -> Result<(), String> {
        let rows = conn
            .prepare("SELECT id, data FROM plan_images")
            .and_then(|mut stmt| {
                stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
                    .collect::<rusqlite::Result<Vec<(String, String)>>>()
            })
            .map_err(|e| e.to_string())?;
        let good = rows
            .into_iter()
            .filter(|(id, data)| checked_id(data).as_ref() == Ok(id));
        self.0.lock().unwrap().extend(good);
        Ok(())
    }

    /// Deja en el archivo las imágenes de `used` y ninguna otra.
    pub fn write(&self, conn: &mut Connection, used: &[&str]) -> Result<(), String> {
        let run = |conn: &mut Connection| -> rusqlite::Result<()> {
            let tx = conn.transaction()?;
            let stored: Vec<String> = tx
                .prepare("SELECT id FROM plan_images")?
                .query_map([], |row| row.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            for id in stored.iter().filter(|id| !used.contains(&id.as_str())) {
                tx.execute("DELETE FROM plan_images WHERE id = ?1", [id])?;
            }
            let images = self.0.lock().unwrap();
            for id in used.iter().filter(|id| !stored.iter().any(|s| s == *id)) {
                if let Some(data) = images.get(*id) {
                    tx.execute(
                        "INSERT OR IGNORE INTO plan_images (id, data) VALUES (?1, ?2)",
                        params![id, data],
                    )?;
                }
            }
            tx.commit()
        };
        run(conn).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stored(conn: &Connection) -> Vec<String> {
        conn.prepare("SELECT data FROM plan_images ORDER BY data")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    }

    #[test]
    fn a_file_keeps_only_the_images_it_uses_and_they_come_back_from_memory() {
        let images = PlanImages::default();
        let a = images.add("data:image/webp;base64,AAAA".into()).unwrap();
        let b = images.add("data:image/png;base64,BBBB".into()).unwrap();
        assert_ne!(a, b);
        // La misma imagen, la misma clave.
        assert_eq!(images.add("data:image/webp;base64,AAAA".into()).unwrap(), a);

        let mut file = Connection::open_in_memory().unwrap();
        file.execute_batch(crate::db::PROJECT_SCHEMA).unwrap();
        images.write(&mut file, &[&a]).unwrap();
        images.write(&mut file, &[&b]).unwrap();
        assert_eq!(stored(&file), ["data:image/png;base64,BBBB"]);
        // Deshacer el cambio de plano y volver a guardar: la anterior vuelve.
        images.write(&mut file, &[&a, &a]).unwrap();
        assert_eq!(stored(&file), ["data:image/webp;base64,AAAA"]);

        // Otra sesión: lo que trae el archivo.
        let later = PlanImages::default();
        later.read(&file).unwrap();
        assert_eq!(
            later.get(&a).as_deref(),
            Some("data:image/webp;base64,AAAA")
        );
        assert_eq!(later.get(&b), None);
    }

    #[test]
    fn a_received_file_cannot_bring_links_nor_replace_another_image() {
        let images = PlanImages::default();
        let good = images.add("data:image/webp;base64,AAAA".into()).unwrap();
        let file = Connection::open_in_memory().unwrap();
        file.execute_batch(crate::db::PROJECT_SCHEMA).unwrap();
        for (id, data) in [
            ("link", "https://example.com/plan.png"),
            (good.as_str(), "data:image/webp;base64,BBBB"),
        ] {
            file.execute("INSERT INTO plan_images VALUES (?1, ?2)", [id, data])
                .unwrap();
        }
        images.read(&file).unwrap();
        assert_eq!(images.get("link"), None);
        assert_eq!(
            images.get(&good).as_deref(),
            Some("data:image/webp;base64,AAAA")
        );
    }

    #[test]
    fn only_bitmap_images_are_accepted() {
        let images = PlanImages::default();
        for bad in [
            "data:image/svg+xml;base64,AAAA",
            "https://example.com/plan.png",
            "data:text/html;base64,AAAA",
        ] {
            assert!(images.add(bad.into()).is_err(), "{bad}");
        }
        assert!(images
            .add(format!("data:image/png;base64,{}", "A".repeat(MAX_CHARS)))
            .unwrap_err()
            .contains("too big"));
    }
}
