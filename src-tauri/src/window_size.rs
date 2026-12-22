//! La ventana abre como se la dejó: maximizada o del tamaño que tenía. La
//! primera vez, maximizada, que es como entran el pinout y la lista de cables;
//! antes abría siempre chica y había que agrandarla cada vez.

use crate::settings;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, LogicalSize, Manager, WebviewWindow, Window};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct WindowSize {
    pub maximized: bool,
    /// Sin maximizar, en píxeles lógicos: en otra pantalla se ve igual de grande.
    pub width: f64,
    pub height: f64,
}

impl WindowSize {
    fn fits(&self, screen_width: f64, screen_height: f64) -> bool {
        self.width <= screen_width && self.height <= screen_height
    }
}

/// Al abrir el programa. Si no entra en la pantalla de ahora (se cerró en un
/// monitor más grande), maximizada: centrada, la barra con el botón de cerrar
/// quedaba afuera.
pub fn restore(app: &AppHandle, window: &WebviewWindow) {
    let screen = window
        .current_monitor()
        .ok()
        .flatten()
        .map(|m| m.size().to_logical::<f64>(m.scale_factor()));
    match settings::load(app).window {
        Some(size) if screen.is_none_or(|s| size.fits(s.width, s.height)) => {
            let _ = window.set_size(LogicalSize::new(size.width, size.height));
            let _ = window.center();
            if size.maximized {
                let _ = window.maximize();
            }
        }
        _ => {
            let _ = window.maximize();
        }
    }
}

/// Al cerrarlo. Si no se puede guardar no se avisa: la próxima vez abre con otro tamaño.
pub fn remember(window: &Window) {
    let (Ok(maximized), Ok(minimized), Ok(size), Ok(scale)) = (
        window.is_maximized(),
        window.is_minimized(),
        window.inner_size(),
        window.scale_factor(),
    ) else {
        return;
    };
    if minimized {
        return;
    }
    let size = size.to_logical::<f64>(scale);
    let _ = settings::update(window.app_handle(), |s| {
        s.window = Some(next(s.window, maximized, size.width, size.height));
    });
}

/// Maximizada, lo que mide es la pantalla: se conserva el tamaño que tenía sin maximizar.
fn next(before: Option<WindowSize>, maximized: bool, width: f64, height: f64) -> WindowSize {
    match before {
        Some(before) if maximized => WindowSize {
            maximized,
            ..before
        },
        // Nunca tuvo otro: el de `tauri.conf.json`.
        None if maximized => WindowSize {
            maximized,
            width: 1180.0,
            height: 760.0,
        },
        _ => WindowSize {
            maximized,
            width,
            height,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_size_from_a_bigger_screen_doesnt_fit() {
        let big = next(None, false, 2300.0, 1250.0);
        assert!(big.fits(2560.0, 1440.0));
        assert!(!big.fits(1366.0, 768.0));
    }

    #[test]
    fn maximizing_keeps_the_size_it_goes_back_to() {
        let small = next(None, false, 1300.0, 800.0);
        assert_eq!((small.maximized, small.width), (false, 1300.0));
        let big = next(Some(small), true, 1920.0, 1040.0);
        assert_eq!(
            (big.maximized, big.width, big.height),
            (true, 1300.0, 800.0)
        );
        assert_eq!(next(None, true, 1920.0, 1040.0).width, 1180.0);
    }
}
