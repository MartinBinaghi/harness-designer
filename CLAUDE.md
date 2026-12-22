# Software de diseño de arneses — Plan del proyecto

Documento de referencia con las decisiones tomadas hasta ahora. Pensado para usarse como contexto del proyecto (por ejemplo como `CLAUDE.md` o `docs/PLAN.md`).

---

## 0. Principios de trabajo (leer primero)

- **Este plan es un documento vivo, no un contrato.** Se escribió antes de tener código; es esperable que cambie a medida que se diseña e implementa.
- **El proyecto todavía no tiene usuarios ni clientes reales.** No hay compatibilidad hacia atrás que mantener: ni archivos de proyecto, ni APIs, ni datos que preservar.
- **No se mantiene lo hecho a cualquier costo.** Si un diseño, una estructura de datos o una decisión de arquitectura resulta mala o mejorable, **se cambia ahora**, que es el momento más barato. Preferir rehacer limpio antes que parchear, agregar capas de compatibilidad o dejar código muerto "por las dudas".
- **Prolijidad sobre velocidad.** Código claro, bien separado y con tests en la lógica de cálculo (largos, nets, diámetros, costos). Nada de deuda técnica asumida a propósito en esta etapa.
- **Prolijidad, también de primera importancia** (regla de Martin, 2026-10-26): el código y el proyecto tienen que estar ordenados de la forma más clara posible — carpetas por responsabilidad, nombres con un criterio único, archivos chicos y con un solo tema, nada generado o suelto en la raíz. Al tocar una zona desordenada, se ordena.
- **Estabilidad, rendimiento, escalabilidad y seguridad son de primera importancia** (regla de Martin, 2026-10-26). No importa si algo lleva más tiempo: siempre se hace la solución de fondo antes que un parche para salir del paso. Si aparece un parche existente, se reemplaza por la solución correcta cuando se toca esa zona.
- **Cuando algo cambie, se actualiza este documento** (qué cambió y por qué), para que el plan siempre refleje el estado real del diseño.
- **Decisiones técnicas vs. de dominio:** los cambios de arquitectura o implementación se pueden proponer y hacer con libertad, explicando el motivo. Lo que afecta cómo se trabaja en el taller (flujo de armado, qué datos se cargan, cómo se leen las hojas, criterios de corte o de terminación) se consulta con Martin antes de cambiarlo.
- **Ya hay proyectos reales en uso** (el arnés TC2000 de Martin): todo cambio en el formato de los archivos de proyecto o de biblioteca va con su **migración versionada** (ver sección 2), nunca con lecturas que toleran columnas faltantes.
- **Bitácora obligatoria: `docs/BITACORA.md`.** Desde el inicio del proyecto se lleva un registro del estado y de las decisiones:
  - **Estado actual**: etapa en curso, qué funciona, qué falta, próximos pasos. Se reescribe para reflejar siempre el presente.
  - **Registro de decisiones**: una entrada por decisión (fecha, qué se decidió, por qué, alternativas descartadas). Solo se agregan entradas; no se borran. Si una decisión se revierte, se agrega una nueva entrada que lo explique.
  - **Registro de sesiones**: al terminar cada sesión de trabajo, una entrada breve con fecha y qué se hizo.
  - Se actualiza **al final de cada sesión de trabajo** y cada vez que se toma o cambia una decisión.
  - Diferencia con este plan: el plan describe **el diseño vigente**; la bitácora cuenta **cómo se llegó ahí y dónde estamos**.

---

## 1. Objetivo

Aplicación de escritorio para diseñar arneses de cableado para autos de competición (TC2000, Rally, etc.). Permite modelar el arnés (conectores, cables, segmentos, ramas, splices, largos), calcular costos, largos de corte y diámetros de bundle, consultar la conectividad de cada pin y, opcionalmente, calcular la construcción concéntrica de cada segmento.

Uso inicial: personal. A futuro, posibilidad de venderlo, así que las decisiones de arquitectura deben dejar esa puerta abierta.

**Alcance de un proyecto: un arnés.** No se modela el auto completo. Los conectores de interconexión (entre arneses; se evita la palabra "interco" porque en TC2000 ya significa intercomunicador) se tratan como conectores del arnés con referencias externas (ver 4.2). El modelo deja la puerta abierta a proyectos multi-arnés en el futuro.

---

## 2. Decisiones de arquitectura

| Tema | Decisión |
|---|---|
| Tipo de aplicación | Instalable, 100% funcional offline. No es un proyecto web. |
| Plataforma | Windows primero. Mac/Linux más adelante. |
| Stack | Tauri (frontend web + núcleo Rust) con SQLite. |
| Portabilidad | No usar APIs exclusivas de Windows (rutas fijas, registro, etc.) para que el paso a Mac/Linux sea compilar y probar. |
| Archivos | Un archivo por proyecto (arnés), copiable y respaldable. Proyectos y bibliotecas guardan la **versión del formato** en el encabezado del archivo (`PRAGMA user_version`), con **migraciones numeradas** (`db.rs`): al abrir o guardar sobre un archivo de una versión anterior, se copia a `<archivo>.v<N>.bak` y se migra en una sola transacción; uno de una versión más nueva no se toca (se avisa); y en todos los casos sus tablas y columnas tienen que coincidir exactamente con el esquema actual, o no se abre. No se guarda un arnés encima de una biblioteca ni al revés. Los archivos que trae el instalador se abren en solo lectura y un test asegura que estén en la versión actual. **Una sola ventana:** abrir el programa otra vez trae adelante la que ya está (dos a la vez se pisaban el arnés y la biblioteca). **Un archivo que cambió otra computadora o programa no se pisa sin preguntar** (`open_file.rs`, fecha y tamaño desde la última lectura o escritura): al guardar el arnés se pregunta; la biblioteca deja de guardarse sola y lo dice, hasta volver a abrirla o hacer "Save as" encima. El proyecto se guarda a mano (botón arriba a la derecha y Ctrl+S, en todas las pestañas); si tiene cambios sin guardar, el programa pregunta antes de cerrar, de abrir otro o de empezar uno nuevo (y lo marca con "•" en la barra de estado); deshacer hasta volver a lo que está en el archivo lo deja como guardado. Un proyecto con referencias colgadas (algo que apunta a un elemento borrado) no se guarda: Checks lo muestra como error. Al guardar, lo que había en el archivo queda como `<archivo>.bak` (una versión atrás). **Revisiones congeladas** (formato 6, ver 4.2 Revision): viven dentro del mismo archivo; "Save as" a otro archivo las lleva (las que tenía el archivo pisado se van). **Copia de recuperación:** mientras el proyecto tiene cambios sin guardar, el núcleo lo copia cada 10 s a `recovery.json` (carpeta de configuración de la app, al lado de `settings.json`), con su archivo; se borra al guardar, al quedar sin cambios o al cerrar normalmente. Si al abrir el programa sigue ahí (la app se cerró de golpe), se ofrece recuperarlo: queda abierto con cambios sin guardar respecto de su archivo (deshacer vuelve a lo que está en el archivo). **Último arnés:** `settings.json` recuerda los últimos 5 arneses abiertos o guardados (`recent_projects`, el más reciente primero, sin repetir); al abrir el programa (también después de actualizar) se abre solo el primero, salvo que haya una copia de recuperación pendiente (si se descarta, se abre el último). Si su archivo ya no está, se avisa y se arranca sin proyecto; si mientras tanto se abrió o creó otro arnés, no se lo pisa (`open_last_project`). Si `settings.json` existe pero no se puede leer en ese momento, no se escribe encima. Los demás se abren con "Recent…", junto al botón de abrir en Topology, y desde la lista de la pantalla sin proyecto (solo los que siguen estando). |
| Biblioteca de partes | Separada de los proyectos. Exportable/importable. Incluye imágenes de conectores. Hay una **biblioteca base** de conectores estandarizados (DT/DTM/DTP con su contacto y tapón, Superseal 1.5 con su contacto, Superseal 1.0 hembra de 26 y 34 vías para el MoTeC PDM30, con sus pines y tapón; VAG 1J0 973 724 de bobina, VAG 1J0 973 733 de lambda LSU 4.2, Bosch 1 928 404 669 de lambda LSU 4.9 con sus contactos MCP 1.5K, Bosch Kompakt 1 928 403 966 de 3 vías con sus contactos BDK 2.8 y tapón, termocupla miniatura tipo K, el conector de motor MS3476L24-61P — MIL-DTL-26482 Serie 2, 61 vías, con contacto M39029/4-110 y tapón MS27488-20 —, su receptáculo MS3470A24-61S con contacto M39029/5-115, el MS3476A20-41P (41 vías, inserto 20-41) y su receptáculo MS3470A20-41S, el par MS3470L16-26P / MS3476L16-26S (26 vías, inserto 16-26: receptáculo de pines y su ficha de sockets), el Deutsch Autosport AS614-35SN (carcasa 14, 37 vías 22D, el del MoTeC SDL) con su contacto 38943-22 y tapón 600300-22, la Delphi GT 150 de 3 vías hembra con sus terminales y tapón, los conectores del arnés de la ECU Marelli SRG 140/141 "SRG14x LOOM A" y "SRG14x LOOM K", las fichas Mini Timer del taller "MINI TYMER 02W-F" y "ORIGINAL 03W_F" con sus contactos Junior Power Timer 2.8 y el ojal "RING TERMINAL 16mm2 M6", con el nombre de la planilla del taller (en inglés, como la interfaz) hasta tener su número de parte), cable M22759/32, par trenzado Ethernet de 24 AWG, termocontraíble Raychem (DR-25 sin adhesivo, ATUM con adhesivo) boots moldeados Raychem (202A142, 202A163 y 202K142 rectos, 222A163 a 90°) y **dispositivos** con el nombre y la función de cada vía (el MoTeC SDL, del apéndice M de su manual), todo eso que llega a cada biblioteca de dos maneras: **sola, al abrir el programa**, solo las partes que esa biblioteca nunca recibió (desde el formato 6 de biblioteca: guarda qué partes de la base recibió, así lo que el usuario borró o renombró no vuelve; no completa datos de las que ya tiene; avisa qué sumó y se deshace con Ctrl+Z), y con el botón **"Add standard parts"**, que suma todo lo que falte aunque se haya borrado y completa datos vacíos. Las partes se reconocen por número de parte o por uno anterior (`PREVIOUS_NUMBERS`: al cambiarle el número a una parte de la base, el viejo va ahí). Sus datos están marcados como no verificados hasta confirmarlos con el datasheet. **No hay que cargarla cada vez:** al iniciar se abre sola la última biblioteca usada (la recuerda `settings.json`, en la carpeta de datos de la app); sin esa configuración, la biblioteca por defecto, **`Documentos\Harness Designer\library.db`** (a la vista para respaldarla, y fuera de la carpeta de datos, que el desinstalador puede borrar), y si no existe, se crea ahí copiando la que trae el instalador. **El instalador trae la biblioteca del taller** (la de Martin, publicada con el programa; antes de cada release se copia con `bundle_my_library`, en `src-tauri/src/bundled.rs`) y un **arnés de ejemplo** inventado armado con sus partes, que se genera desde el código (un test asegura que el del instalador coincide). Cada cambio se **guarda solo** en su archivo, escribiendo **solo las partes que cambiaron** (si un guardado falla, el siguiente escribe todo); "Save as" la copia a otro archivo (con sus fotos), que pasa a ser el que se abre. |
| Configuración | Nada específico del taller en el código: moneda, markup, márgenes, unidades, valor hora, prefijos de nomenclatura, colores por tipo de señal, etc. van en configuración. |
| Moneda | Precios en USD, con fecha de actualización de cada precio. |
| Deshacer/rehacer | Contemplarlo desde el inicio en la arquitectura. Ctrl+Z y Ctrl+Y actúan sobre el documento de la pestaña (la biblioteca en Library, el arnés en las demás); en un campo a medio escribir o un buscador, sobre lo escrito (`platform/draftText.ts`). |
| Estructura del código | `src/` (pantalla, TypeScript): `screens/` una pestaña por archivo (o carpeta, como `library/` y `diagram/`), `panels/` árbol e Inspector, `components/` piezas que usan varias pantallas, `logic/` funciones puras sin React (con tests en `tests/`, `pnpm test`), `model/` los tipos de datos (los mismos que el núcleo), `platform/` el puente con el núcleo y el sistema, `styles/` un CSS por zona. `src-tauri/src/` (núcleo, Rust): un módulo por tema; los grandes son carpetas (`calc/`, `checks/`, `topology/`, `base_library/`, `model/library/`, `model/project/`) con un archivo por tema y sus tests al lado. Sin advertencias de `cargo clippy`. **Ninguna pantalla importa de otra**: lo compartido va a `components/` o `logic/`. Archivos en inglés (como la interfaz), comentarios en castellano. |
| Dónde vive cada regla | **Cada regla del taller en un solo lugar: el núcleo (Rust).** La pantalla (TypeScript) muestra y edita, pero no recalcula: costos, chequeos, "Termina en" y los calibres ya interpretados le llegan juntos en `calc_results`, calculados con lo que el núcleo ya tiene (no se le manda el proyecto en cada pedido) y guardados por **revisión** (cada estado distinto del proyecto o la biblioteca tiene su número): pedirlos dos veces sin cambios no recalcula. |
| Actualizaciones | El programa se **actualiza solo** desde las releases de GitHub (plugin updater de Tauri): al abrir busca si hay una versión nueva (sin internet no pasa nada; todo lo demás sigue offline) y la ofrece en la barra de estado, donde también se ve la versión instalada (clic: buscar a mano). Instala en modo actualización: sin desinstalar, conservando los datos, y vuelve a abrir la app; antes guarda lo pendiente de la biblioteca y pregunta si el proyecto tiene cambios sin guardar. **Solo instala lo firmado con la clave del taller** (la privada la guarda Martin, fuera del repo; la pública va en `tauri.conf.json`), y la firma lleva la versión (`requireSignedVersion`: nadie puede hacer pasar una versión vieja por nueva). Cada release es una versión normal (no pre-release) con el instalador y su `latest.json` (`tools/release/latest-json.mjs`). |
| Licencia/activación | No se resuelve ahora. |

---

## 3. Etapas

1. **Modelo de datos**: biblioteca, instancias, cables, segmentos, splices y funciones, con formato de archivo versionado.
2. **Carga por tablas** (sin editor gráfico): consulta de pin (recorrido físico + net), consulta inversa por segmento, chequeos automáticos. Detalle en la sección 7.
3. **Costos y lista de corte**: partes, mano de obra, márgenes, markup.
4. **Diámetro estimado por segmento**: selección de termocontraíble y boots.
5. **Editor visual**: diagrama de armado (no escalado, con medidas) + vista esquemática pin a pin generada automáticamente. Detalle en la sección 10.
6. **Exportaciones e impresión**: PDF de lista de corte, hojas de pinout por conector (mismo formato que las hojas actuales del taller), etiquetas, **hoja de armado** (el diagrama con medidas, en A4/A3, para llevar a la mesa). Pestaña **Print**: las hojas se arman en HTML (vista previa = lo que sale impreso, A4/A3) y se imprimen con el diálogo del sistema, que también guarda como PDF; las etiquetas además se exportan a CSV.
7. **Módulo de construcción concéntrica** (opcional), con y sin fillers.
Entre la 6 y la 7: **release de prueba 0.1.0** (instalador de Windows, biblioteca y arnés de ejemplo incluidos) para armar un arnés real del taller y ajustar con el uso.
8. **Futuro**: Mac/Linux, licencia, biblioteca distribuible, proyectos multi-arnés (vínculo real entre conectores de interconexión), inventario/stock (descontar del BOM lo que ya hay en el taller), **vista realista/3D o simulación del cableado** (requiere agregar coordenadas espaciales al modelo; se puede sumar sin romper lo existente).

La idea es que desde la etapa 3 el programa ya sea útil en el taller.

---

## 4. Modelo de datos

### 4.1 Biblioteca (catálogo reutilizable)

**Part** — base común de todo lo que se compra
- **nombre** (`name`, formato 7 de biblioteca): con lo que se la busca, se la elige y se la muestra ("DT 2-way female", "Tablero del cliente"). Sin nombre, se usa el número de parte, y si tampoco tiene, la descripción (`partName` en la pantalla, `Part::label` en el núcleo). Al crearla se pide el nombre, el número o los dos, sin repetir entre partes del mismo tipo
- `part_number`: el **número de parte** del fabricante, para comprarla. Acompaña al nombre donde hace falta saber exactamente cuál es: las listas para elegir, las hojas y la lista de materiales
- **Las partes de la base llevan nombre** en inglés, como la interfaz (`base_library/names.rs`; un test pide uno para cada conector, contacto, tapón y boot nuevo), salvo las que ya se leen por su número (cables, termos, dispositivos y las que llevan el nombre de la planilla del taller)
- fabricante, descripción, categoría
- unidad de compra (unidad / metro), cantidad por pack
- precio (USD), fecha del precio

Cada tipo de parte extiende `Part`:

**ConnectorDef**
- **género** (macho/hembra)
- tamaño de carcasa, cantidad de vías
- lista de cavidades (la cantidad de vías es el largo de la lista, no un campo aparte): identificador tal cual el fabricante (1, 2… / A, B… / a, b…, **distinguiendo mayúsculas y minúsculas**; el DT de 3 vías va A, B, C) y tamaño de contacto que acepta
- **imágenes**: vista lateral, frontal y trasera, con numeración de pines. Cada ConnectorDef guarda su propia vista frontal (la numeración de macho y hembra está espejada; no se deriva de la contraparte). Se guardan **dentro del archivo de la biblioteca** (achicadas a 800 px, WebP), no como ruta a un archivo externo, para que la biblioteca se pueda copiar a otra máquina; van en una tabla aparte de las fichas, así no viajan ni se reescriben con cada edición: la pantalla trae cada foto recién cuando la muestra. Cargar o sacar una foto se escribe directo, como un adjunto (no entra en deshacer). Se ven en el Inspector al seleccionar un conector y (la frontal) en la hoja de pinout del doble click en el diagrama. Además, para las familias conocidas (Deutsch DT/DTM/DTP, Superseal 1.5, Superseal 1.0 de 26 y 34 vías — los del MoTeC PDM30/M1 —, VAG de bobina y de lambda — rectos del lado del pin 1 y redondeados del otro —, termocupla miniatura tipo K, fichas Mini Timer, Delphi GT 150 y Bosch Kompakt en línea de 2 a 4 vías, conectores A y K de la Marelli SRG 140/141, MIL-DTL-38999 por MIL-STD-1560 — también Deutsch Autosport AS, que usa los mismos insertos —, MIL-DTL-26482 Serie 2 con el mismo arreglo — confirmado con fotos del MS3476L24-61P y del receptáculo 16-26 —, y su inserto 20-41, leído de fotos del MS3476A20-41P) el programa **dibuja la cara** a partir de la serie y las vías: contorno, traba y número de cada vía, vista de acople o lado cables, con las vías usadas resaltadas; avisa cuando la numeración no está confirmada con el fabricante; un botón la abre en grande sobre la ventana (Esc o clic afuera la cierra)
- contraparte (opcional): el ConnectorDef con el que enchufa
- **contacto y tapón por defecto**: el contacto que lleva cada vía con cable y el tapón de las vías sin usar, **uno por conector** (en el taller cada familia usa un solo contacto). El proyecto no los carga vía por vía: el programa los asigna; si el calibre de un cable no entra en el contacto del conector, usa otro de la biblioteca del mismo tamaño y género que sí sirva, y si no hay, avisa
- **sin contactos aparte** (sí/no): el cable va directo a la pieza, sin contacto ni tapón (la termocupla miniatura, de bornes a tornillo; un ojal, que se crimpea directo sobre el cable); no se le asignan ni se avisa que falten
- **parte trasera**, redonda (Ø) o rectangular (ancho × alto; se usa la diagonal): necesaria para dimensionar termo con adhesivo que pasa por encima del conector
- **terminación sugerida**: boot / termo con adhesivo / nada (ej. Amphenol de interconexión → boot; DTM → termo con adhesivo)
- **largo de la pieza de termo con adhesivo** que se corta para ese conector (varía según el conector): va en la hoja de corte y suma metros al BOM
- los terminales sueltos (ej. AMP 6.3, ojales) se modelan como conector de una sola cavidad

**DeviceDef** — dispositivo con pinout conocido (ej. MoTeC PDM30, MoTeC C185, ECUs, un volante del cliente)
- lista de conectores del dispositivo (ej. PDM30: A 34 vías, B 26 vías, C perno M6), cada uno referenciando la carcasa **del lado del arnés** (la que se compra; su ConnectorDef da las vías)
- por cada pin: **nombre** (ej. `OUT11`, `AV3`) y función (ej. "8 A Output 11")
- **pines en paralelo**: una misma salida en varios pines (ej. PDM30 OUT1 = A1 + A10). No se cargan aparte: **el mismo nombre en dos vías** ya lo indica (la pantalla lo marca "also A10"); en "Goes to" se escriben con la vía ("PDM30 OUT1 (A10)")
- permite referenciar destinos por nombre ("PDM OUT11") y que el programa resuelva el pin (A6)
- en el proyecto, un conector puede ser directamente **"el conector A del PDM30"** (se elige junto a las carcasas): trae su carcasa y el nombre de cada pin, que aparece en las hojas ("PDM30 · OUT11 (X9:A6)", y OUT11 como función en el bloque del PDM)
- se carga una vez y sirve para todos los proyectos. Normalmente el pinout lo manda el cliente con el pedido: se **pega** su tabla (Excel o PDF) y se elige qué columna es la vía, el nombre y la función

**ContactDef**
- género, tamaño de contacto
- rango de calibre (mín./máx.) — se usa para validar la sección total cuando hay varios cables en un mismo contacto
- **corriente máxima** (A, opcional; ver 5.5)

**SealPlugDef** (tapón de cavidad)
- tamaño de contacto que cubre

**WireDef**
- calibre (mm² o AWG), norma/tipo (ej. M22759/32), color
- **diámetro exterior** (indispensable para diámetros y trenzado)
- margen de corte por defecto de este tipo de cable (opcional; ej. ethernet con más margen)
- **corriente solo al aire** (A, por conductor, con 40 °C de ambiente y 60 °C de aumento, como la da Raychem), **temperatura máxima** (°C) y **resistencia del conductor** (mΩ/m a 20 °C), opcionales (ver 5.5); la capacidad donde pasa la calcula el programa con el mazo (formato 5 de biblioteca)
- conductores: 1 para cable simple; para multiconductor comprado (par trenzado, apantallado), lista de conductores internos + malla/drenaje. En la biblioteca se carga la cantidad de conductores; el diámetro exterior es el del cable entero

**SpliceDef**
- rango de calibre, cantidad máxima de cables

**ComponentDef** (resistencias, diodos)
- tipo, valor (ej. 100 Ω), encapsulado

**CoveringDef** (termocontraíble, sleeving — normalmente Raychem)
- diámetro suministrado, diámetro contraído, espesor de pared contraído
- con o sin adhesivo

**AccessoryDef** (moldes, backshells, etiquetas)
- **boot** (recto / 90°): lista de conectores compatibles (serie + tamaño de carcasa) y rango de diámetro del lado cable; largo de la pata
- **transición / molde en T**: tres patas, cada una con rango de diámetros y largo; va en nodos de breakout
- otros (backshells, etiquetas): tipo, rango de diámetros

**SignalType** (configuración) — tipos de señal con color por defecto
- ej.: 5V → violeta, 0V → negro, Señal → azul, 12V → rojo, GND → blanco, CAN, Ethernet…
- configurable por el usuario; no sigue ninguna norma

### 4.2 Proyecto (un arnés)

**Project** (= un arnés)
- nombre, **código del arnés** (ej. `MOT-01`), cliente, revisión, versión del formato de archivo
- **conector principal**: donde va la etiqueta del arnés (nombre + código)
- configuración: markup, margen de corte global (por defecto 10%), paso de trenzado por defecto, factor de llenado, **repuesto por categoría de parte** (%) y costo de materiales **sobre lo usado o sobre lo comprado**. Se edita en el Inspector haciendo clic en el nombre del arnés en el árbol; un proyecto nuevo arranca con los valores por defecto
- mano de obra: horas estimadas × valor hora
- **caída de tensión máxima** desde la fuente hasta cada carga (V; 0,5 por defecto, ver 5.5)
- **temperatura ambiente** del aire alrededor del arnés en uso (°C; 70 por defecto, el de la FAA, también para el arnés de motor de Martin; formato 9), para la capacidad de los cables (5.5)
- **errores y avisos aceptados** (formato 10): los de Checks que se saben y están bien para este arnés, cada uno con una nota de por qué (ver 12)


**Node** — punto de la topología
- tipo: extremo de conector / breakout / punto de splice / punto de masa
- en breakouts, **terminación**: molde en T / termo con adhesivo / **boot recto** / nada; con termo con adhesivo, el **largo de la pieza** (va encima de los termos que llegan al breakout: solo cuenta para el BOM y el costo); con boot recto (el mismo de los conectores de motor), **los tramos que salen por su punta chica**: uno o varios, que la punta aprieta juntos (en el arnés de Martin los cables de la ECU doblan en U: por la boca grande salen la ECU, el motor y la masa; por la punta, los demás conectores); la boca grande, más rígida, queda en el breakout, del lado con más cables

**Segment** — tramo físico entre dos nodos
- nodo A, nodo B, **largo**
- **sale hacia atrás** (opcional): en vez de seguir hacia adelante, vuelve desde su breakout hacia el conector principal, al lado del tramo que llega. Solo cambia el dibujo: diagrama de armado y hoja de armado
- paso de trenzado (opcional; si no, usa el del proyecto)
- coberturas aplicadas (qué termocontraíble/sleeving y en qué largo)

**ConnectorInstance** (ej. "X4 · Damper FL")
- ID corto, **nombre descriptivo** (es la etiqueta del conector), ConnectorDef (la carcasa) o conector de un dispositivo (ver DeviceDef), nodo
- **terminación de salida**: boot (recto / 90°) / termo con adhesivo / nada — por defecto la sugerida por el ConnectorDef
- backshell (opcional)
- **estado**: completo / **pendiente** (ej. "falta pinout y conector, se envía después")
- **interconexión**: marca de conector de interconexión (entre arneses; no confundir con "interco" = intercomunicador en la jerga del taller), campo opcional "enchufa con" (hoy texto libre; a futuro vínculo real a otro arnés, con la comparación pin por pin: Martin lo deja para después, 2026-12-21). Se ve con qué enchufa ("⇄ Adquisición · ADQ. Chassis", o "⇄ other harness" sin texto; `matesWith` en `logic/sheets.ts`) debajo del conector en el diagrama y su hoja impresa, en la lista y el recuadro de cada salida de la hoja de armado y debajo del nombre en la hoja de pinout
- **oculto** ("Hidden", formato 11; Martin, 2026-12-21: el chasis sin wastegate): no va en esta versión del arnés. Queda cargado, pero ni él ni lo que solo existe por él aparecen en el diagrama, el esquema ni las hojas, ni se cortan, compran o chequean. La regla vive en el núcleo (`model/project/built.rs`): se lleva sus cables; un splice al que con eso le queda un solo cable se va con ese cable (y así siguiendo); los splices y masas que quedan sin cables; y su rama (tramos y breakouts que quedan colgando sin nada). Un splice que todavía une varios cables sigue aunque ya no alimente nada (los tres del PDM de la wastegate): no se distingue de un puente que sí se usa, así que se oculta a mano (ver SpliceInstance). Las cuentas de `calc_results` se hacen sobre el arnés así (`as_built`), que además devuelve qué se ocultó; las pantallas dibujan sin eso (`logic/hidden.ts`) y editan el proyecto entero. El principal no se oculta. En la lista de Connectors y en el árbol se ve "hidden"; los cables ocultos, atenuados en Wires

**CavityAssignment** — una por cavidad del conector
- el contacto (si tiene cable) o el tapón (si no) **no se cargan acá**: salen del ConnectorDef (ver 4.1)
- **puede tener más de un cable** (ej. 2 cables 22 AWG en un contacto DTM)
- **referencia externa** (texto, opcional): qué hay del otro lado cuando el pin sale del arnés (conectores de interconexión, destinos no modelados). Ej. "Comunicación motor", "Eng ECU 5V VREF4"
- **fuente** (sí/no, formato 8): la corriente de su circuito entra al arnés por esta vía (una salida del PDM, el pin que trae el 12V de otro arnés) o un retorno vuelve por ella. Se marca por vía y no por conector porque un mismo conector es fuente de un circuito y carga de otro (X6 del arnés interno trae los 12V y recibe los 5V de la ECU). Solo hace falta en los circuitos con splices y corriente cargada (ver 5.5)

**GroundPoint** — punto de masa / ojal (ej. "G1 · Masa chasis", ojal Ø6)
- terminal usado, ubicación (nodo)

**SpliceInstance** (ej. "SP1 · Bobinas pin 2")
- ID corto, **nombre** (opcional, para reconocerlo; se ve en la lista de Splices, el árbol, el esquemático y en "Termina en": "(vía SP1 · Bobinas pin 2)"), SpliceDef
- **oculto** ("Hidden", formato 12): no va en esta versión del arnés, con todos sus cables (en Splices o en el Inspector). Para lo que queda de un conector oculto y la regla no puede saber que sobra (ver ConnectorInstance)
- ubicación: **en un nodo**, o **sobre un segmento a X mm de uno de sus extremos** (ej. unión de 5 cables a 2 cm del conector, de donde sale un cable corto al pin). Sobre un segmento, el recorrido y el largo usan la posición real: hacia el extremo desde el que se mide, X mm derechos (sin trenzado: es el pedazo bajo el boot); hacia el otro, el resto del tramo. El splice parte el tramo en dos pedazos (ver 4.3). Una distancia fuera del tramo se toma en la punta y Checks avisa. Lo mismo para un componente sobre un segmento

**ComponentInstance** (ej. "R1 · Terminación CAN 100Ω")
- ComponentDef, conectado entre dos extremos (pines/cables)

**WireInstance**
- ID, WireDef, color (sugerido por el tipo de señal, modificable)
- extremo A y extremo B: cavidad de conector, splice, punto de masa, componente o **suelto en un nodo** (el cable llega hasta ahí y queda sin conectar, ej. el del pedal 2: tiene recorrido y largo, va en la lista de corte y no es un error en Checks; "Termina en" lo muestra como "loose · node N"; en las hojas, por lo que hay en el nodo: "loose at INTERCO")
- **función**, en dos partes:
  - **tipo de señal** (SignalType): define el color sugerido
  - **nombre específico** (ej. "Damper FL", "Brake Press Rear")
- margen de corte manual (opcional)
- **consumo** (A) de lo que alimenta y **límite de la protección** (A) que lo alimenta (canal del PDM, fusible), los dos opcionales (ver 5.5)
- **largo de corte a mano** (opcional): manda sobre el calculado, sin margen y aunque el cable no tenga recorrido (ej. un destino que no está dibujado en la topología); en las hojas se marca "by hand"
- etiqueta individual (opcional)

**TwistGroup** — cables sueltos trenzados en el taller (ej. "twist I", "twist II")
- lista de cables, blindaje (sí/no), drenaje
- en el cálculo concéntrico cuenta como un solo elemento
- distinto de un cable multiconductor comprado (que es un CableInstance)

**CableInstance** — cable comprado de varios conductores (ej. "WC1", el par trenzado de una termocupla)
- WireDef con conductores; cada conductor es un WireInstance del arnés (con sus extremos, función y color) y lleva el tipo de cable del cable
- se corta **una vez, del largo de su conductor más largo** (para que lleguen todos) y suma al BOM una vez
- en el mazo es **un solo elemento**, con el diámetro del cable entero; solo en un tramo no se trenza (sus conductores se miden sobre el cable)
- se elige desde el cable, en el Inspector ("Bought cable"); uno sin conductores se borra

**Revision** (pestaña **Revisions**, formato 6)
- nombre (A, B, 2…; no se repite), fecha, notas y una **copia entera del proyecto** tal como estaba, dentro del mismo archivo del arnés (tabla `revisions`). La copia es un archivo de proyecto (los bytes del SQLite) en el formato del programa que la congeló; al leerla se pone al día en memoria con las mismas migraciones que un archivo, sin reescribirla.
- **Freeze**: el campo "revisión" del arnés pasa a ese nombre, se guarda (si tenía cambios, también: "Save and freeze") y queda la copia. No entra en deshacer, como las fotos de la biblioteca. Se puede borrar (con confirmación) y **exportar** como archivo de proyecto suelto (para mandarla).
- **Compare** (solo en pantalla): de un estado a otro, cada uno el arnés abierto (con lo que no se guardó), una revisión u **otro archivo** (que no se toca: se lee una copia en memoria, aunque sea de un formato anterior). Lo agregado, lo quitado y lo cambiado, por sección: datos del arnés; conectores (sus datos y, vía por vía, qué cable llega y a dónde va, la referencia externa y la marca de fuente); cables (función, tipo de señal, puntas —sin importar cuál es la A—, tipo, color, largo a mano, margen, etiqueta, cable comprado, trenzado); splices, masas y componentes; topología (tramos: puntas, largo, paso, termo, hacia atrás; breakouts: terminación); grupos de trenzado y cables comprados. Se empareja por ID (X3, W012, SP4; tramos y breakouts por número); partes y tipos de señal con la biblioteca abierta; no cuenta la posición en los dibujos. Lógica en `logic/revisionDiff.ts`.

### 4.3 Datos calculados (no se guardan)

- **Recorrido de cada cable**: como la topología es un árbol, entre dos nodos hay un único camino; se calcula automáticamente. Es lo que recorre de cada segmento: entero, o hasta un splice o componente sobre el segmento.
- **Nets**: se arman recorriendo la conectividad (cable → splice → cable…, cables que comparten cavidad, componentes). Se detienen en conectores de interconexión, referencias externas y **masas** (un ojal es donde termina el cable, no une circuitos: los cables al mismo ojal no forman una net).
- **"Termina en"** de cada pin: destino final, aunque haya splices en el medio (ej. "X9 C185 · 5V · pin 28 (vía SP2)"). Del otro lado de un splice solo se muestra lo que está **del otro lado**: se ocultan los pines que llegan al splice por la misma rama de la topología que el pin consultado (desde una bobina no se ven las otras bobinas, solo los pines del conector de motor; desde el motor se ven todas). Lo que está en el nodo del splice se ve siempre; si no quedara ningún destino, se muestran todos. **No sigue por las masas**: un pin que va a G1 termina en "G1 · GND", no en todo lo atornillado al mismo ojal.
- **Cables por segmento**, por **pedazo**: un splice o componente sobre un segmento lo parte en pedazos (los cables que le entran y los que salen no van juntos en el mazo). Base para diámetro, trenzado, capacidad, concéntrico y consulta inversa.
- **Largo de corte** de cada cable (ver 5.1).
- **Diámetro estimado del bundle** por segmento.
- **BOM, lista de corte, costo total, lista de etiquetas.**
- **Carga eléctrica** (5.5): corriente de cada cable y de cada contacto, protección de cada circuito y caída de tensión.

---

## 5. Reglas de cálculo

### 5.1 Largo de corte

```
largo_con_trenzado = Σ (largo_recorrido_del_pedazo × factor_trenzado_del_pedazo)
largo_de_corte     = largo_con_trenzado × (1 + margen_de_seguridad)
```

Los pedazos son los tramos enteros que recorre el cable y, si una punta está en un splice o componente **sobre un segmento**, solo la parte de ese segmento hasta ahí (ver 4.2 y 4.3). Ejemplo: SP1 a 40 mm de X1 sobre un tramo de 500 mm; el cable de X1 a SP1 recorre 40 mm **derechos** (factor 1: va bajo el boot), corte 44 mm con el 10 %; el de SP1 hacia el otro extremo, 460 mm con el factor de trenzado de ese pedazo, más lo que siga. Entre dos splices del mismo tramo, la distancia entre ellos.

Si el cable tiene **largo de corte a mano**, ese es el largo de corte (no se aplica margen).

**Redondeo** (opcional, por proyecto; se elige en Print → Cut list): el largo de corte se redondea **hacia arriba** al múltiplo elegido (5, 10, 50 o 100 mm), para que ningún cable salga corto. El largo a mano no se redondea.

**Margen de seguridad** — tres niveles, gana el más específico:
1. Margen manual del cable
2. Margen del tipo de cable (WireDef)
3. Margen global del proyecto (10% por defecto)

**Margen mínimo por trenzado**: un cable trenzado recorre una hélice, no una recta.

```
factor = √(1 + (π · D / P)²)
```
- `D`: diámetro de la hélice (diámetro de la capa donde va el cable; el cable central tiene factor 1)
- `P`: paso del trenzado (mm que avanza el bundle por vuelta completa)

Ejemplo: bundle de 10 mm, paso 120 mm, cable en capa exterior (D ≈ 9 mm) → factor ≈ 1,027 → 2,7% mínimo.

- Si se usa el módulo concéntrico, `D` sale de la capa real de cada cable.
- Si no, se estima con el peor caso (capa exterior del diámetro estimado del bundle): resultado conservador.
- Si el margen configurado es menor que el mínimo por trenzado, el programa avisa.
- Un **cable solo** en un pedazo de tramo no se trenza con nada: factor 1 (un par trenzado en el taller solo sí se trenza; un cable comprado solo, no: cuenta como un cable).

**Paso de trenzado por defecto**: en el taller se trenza a ojo, sin un paso fijo. Por eso el paso por defecto se expresa como **múltiplo del diámetro del bundle** (configurable), con un valor conservador (paso corto = más largo de cable):
- Referencia orientativa: paso entre 8 y 16 veces el diámetro del bundle.
- Valor por defecto: **8 × D_bundle** (conservador). Para la capa exterior da un factor ≈ 1,074 (7,4%); con 16 × D_bundle, ≈ 1,019 (1,9%).
- Expresado así, el factor no depende del tamaño del bundle. El 10% de margen habitual del taller cubre incluso el caso conservador.
- Se puede fijar un paso distinto por segmento si hace falta.

### 5.2 Diámetro estimado del bundle

Siempre disponible (aunque no se use el módulo concéntrico).

```
D_bundle = √( Σ dᵢ² / f )
```
- `dᵢ`: diámetro exterior de cada elemento del segmento (cables sueltos; grupos de trenzado y multiconductores como un solo elemento con su propio diámetro)
- `f`: factor de llenado, configurable. **Valor inicial 0,75**, pendiente de calibrar midiendo bundles reales.
- **Con menos de 7 elementos** la fórmula da de menos (dos de 1,26 mm miden 2,52 de ancho y daba 2,06; uno solo daba 1,15 veces el cable): se usa lo que ocupan uno al lado del otro, el círculo que los envuelve (1, 2, 2,155, 2,414, 2,701 y 3 veces el diámetro, para 1 a 6; dos distintos se suman, de 3 a 6 con el diámetro cuadrático medio y no menos que los dos más gruesos juntos). En 7 las dos coinciden (revisado con Martin el 2026-11-26).
- Diámetro final del segmento = D_bundle + 2 × espesor de pared contraído por cada capa de cobertura.
- Donde hay un splice sobre el segmento, el tramo se parte ahí y vale el **pedazo más grueso**, sin sumar los cables que entran y los que salen: el termo no pasa por el splice, que se hace con los termos ya pasados (Martin, 2026-11-19). Un boot o un molde mide el pedazo que llega a su nodo.

Detalle de selección de coberturas y moldes en la sección 9.

### 5.3 Construcción concéntrica (módulo opcional)

Si el usuario no lo usa, trenza como prefiera. Si lo usa, el programa recomienda:

- **Con fillers**: se toma el calibre dominante del segmento como referencia, se arman capas estándar (1-6-12-18…) y los huecos se completan con fillers del mismo diámetro. Indica cuántos fillers, de qué diámetro y en qué capa.
- **Sin fillers**: acomoda los cables reales (calibres mezclados) con una heurística (más gruesos al centro, minimizar huecos). Muestra el acomodamiento sugerido y el diámetro resultante.
- En ambos casos: sentido de trenzado alternado por capa y diámetro final por segmento.
- Los cables multiconductor y los TwistGroup cuentan como un solo elemento.
- Se calcula por segmento, porque la composición cambia en cada breakout.

### 5.4 Costos

- Materiales: **sobre lo usado** por defecto; opción de calcular sobre lo comprado (packs completos).
- Repuesto configurable por categoría (sobre todo contactos, por fallas al crimpear).
- Mano de obra: horas estimadas × valor hora.
- **Markup** (porcentaje de ganancia sobre el costo): opcional, **0% por defecto**. El programa muestra el costo real; quien vende agrega su margen. A futuro, refinable por categoría.
- Todo en **USD**, sin conversión a pesos.
- Detalle en la sección 8.

### 5.5 Carga eléctrica

Decidido con Martin el 2026-11-16 (fuentes en la bitácora). Lógica en `calc/electrical.rs`.

- **Dos corrientes por cable**, cargadas a mano y opcionales: el **consumo** de lo que alimenta (para la caída de tensión) y el **límite de la protección** que lo alimenta (PDM o fusible: el cable y el contacto lo tienen que aguantar).
- **Sentido de la corriente:** sale de las vías marcadas como **fuente** (4.2) y vuelve a las masas, que cuentan como fuente solas (el cable al ojal lleva la suma del retorno). Cada cable va desde su punta más cercana a una fuente, contando cables. Sin fuente en el circuito, o con un cable igual de cerca de dos fuentes (dos fuentes, o un lazo), no se sabe y se avisa. Un cable de vía a vía, sin splice, no necesita fuente: lleva lo mismo de punta a punta.
- **Splice:** lo que entra es lo que sale. Con el consumo de todos los que salen, el único que entra sin consumo toma la suma; si entran varios **en paralelo** (una salida del PDM en dos pines), los que no tienen consumo se reparten lo que falta **al revés de su resistencia** (resistencia del conductor × largo de corte: dos cables iguales, la mitad cada uno; Martin, 2026-11-20; los de largo 0, con el splice en el nodo de su conector, no tienen resistencia y se reparten todo en partes iguales), y si falta uno solo, toma la diferencia (sigue por splices encadenados). Solo ve la resistencia de los cables de este arnés: si los caminos se separan antes (otro arnés, la ECU), el reparto se carga a mano y manda lo cargado. Lo que no se puede saber se avisa y no se adivina: sin fuente, un cable que sale sin consumo, varios en paralelo sin resistencia o largo para repartir, o lo que entra no es lo que sale.
- **Protección:** un cable sin la suya toma la mayor de su circuito (cables unidos por splices o por compartir una vía; las masas y los componentes no unen circuitos).
- **Cable suelto** (de repuesto, "suelto en un nodo"): cuenta 0 A sin cargarlo, así no frena la suma de su splice.
- **Caída de tensión** = consumo × resistencia × largo de corte; en cada carga, la suma de los cables desde la fuente (con varios en paralelo, el peor camino). Sigue también por una **vía con varios cables** que no es la fuente (un puente en el contacto que pasa la corriente a otro equipo); lo que consume el equipo de esa vía no se sabe, así que el consumo del cable que llega se carga a mano (no se deduce) y, si falta, se avisa. Límite por arnés, **0,5 V por defecto** (FAA AC 43.13-1B para 14 V continuo).
- **Contacto:** su corriente es la suma de los cables de su vía; su protección, la mayor.
- **Capacidad de un cable donde pasa** (`calc/capacity.rs`, decidido con Martin el 2026-11-19; fuentes en la bitácora): corriente solo al aire × factor del mazo, el método de la FAA AC 43.13-1B (párr. 11-69) y de la SAE AS50881. Al aire: la del tipo de cable con 60 °C de aumento, escalada por (ΔT/60)^0,57, con ΔT = temperatura máxima del cable − ambiente del arnés (las curvas de la FAA cubren ΔT de 30 a 300 °C: con menos margen no hay dato, y si el ambiente llega a la temperatura del cable, es un error). Factor del mazo: la figura 4 de la AS50881 (1 a 45 cables, 20–100 % de carga) con el % de los cables del tramo que llevan corriente; en cada tramo del recorrido, vale el más exigente. Un cable sin tramos (las dos puntas en el mismo nodo) toma el tramo con más cables de su nodo. Al nivel del mar (la tabla 11-9 de la FAA es para 60.000 ft). Los cables sin consumo cuentan como señales; Checks avisa los que parecen de potencia.
- **Valores de la base:** M22759/32 al aire de Raychem (Wire and Cable 10-59), 150 °C, y resistencia de la FAA AC 43.13-1B, tabla 11-9; contactos de las hojas del fabricante. Sin dato confiable, quedan vacíos y Checks lo avisa.

---

## 6. Nomenclatura

Cada elemento tiene un **ID corto automático** + un **nombre descriptivo**. Prefijos configurables.

**Conectores, splices, masas y componentes se reconocen por su nombre** (Martin, 2026-11-26: "X14" no dice nada mientras se carga y obligaba a ir y venir entre paneles). Donde hay que identificarlos — desplegables, columnas Desde/Hasta, "Goes to", árbol, Inspector, mensajes de Checks, hojas impresas — se muestra el nombre ("Motor:EE"); un splice lleva "SP: " adelante ("SP: 12V+ INJ") para que se sepa qué es. El ID es un código interno: va en su propia columna en las tablas del programa (o después del nombre, más tenue, en las listas), se puede buscar por él, y se muestra solo si no hay nombre. **Las hojas impresas llevan solo el nombre.** En el diagrama de armado en pantalla el ID sigue chico debajo del nombre. Los **cables** siguen identificándose por su ID (W012): sus nombres se repiten ("12V+ COILS" en siete cables). La regla está en `logic/names.ts` (pantalla y hojas) y en `model/project/names.rs` (mensajes de Checks), y los dos lados se prueban con los mismos casos (`tests/name-cases.json`). Como el nombre identifica, Checks avisa si dos conectores, splices o masas se llaman igual, y mientras tanto la lista de "Goes to" les agrega su ID para elegir el que es ("Coil:1 (X14)"); sin el ID, un nombre repetido no se acepta. El CSV de etiquetas para la impresora conserva sus columnas (tipo, ID, texto); la hoja impresa de etiquetas, no.

| Elemento | ID | Ejemplo |
|---|---|---|
| Arnés | código libre | `MOT-01` · "Cableado Motor" |
| Conector | X1, X2… | X4 · "Damper FL" |
| Cable | W001… | W023 · "5V" |
| Splice | SP1… | SP2 |
| Punto de masa / ojal | G1… | G1 · "Masa chasis" |
| Componente | R1, D1… | R1 · "Terminación CAN 100Ω" |
| Cable comprado (varios conductores) | WC1… | WC1 · par de la termocupla |
| Segmento | S01… | (interno) |

- Se usa X (norma IEC) y no C, para no confundir con nombres como "C185" ni con capacitores.
- **Un breakout se reconoce por su número** ("Breakout 2"), uno solo en todos lados: diagrama, árbol, tablas y hojas (`logic/breakouts.ts`). Es el de la hoja de armado: se cuenta desde el conector principal, la rama más grande al final, sobre el arnés como se arma (sin lo oculto). Antes la lista de termo usaba el ID del nodo, y su "Breakout 4" era otro que el del dibujo de armado. Al agregar ramas puede cambiar; por eso Revisions lo compara por el ID del nodo.
- **El género no forma parte del ID** (si se cambia un conector por su contraparte, el ID no cambia). Se muestra siempre al lado: distintivo "H"/"M" en tablas y pinouts, y texto completo en la ficha ("DTM 3 vías hembra"). Opción de visualización "X4-H" / "X4-M", calculada, no guardada.
- **Pines**: identificador tal cual el fabricante, distinguiendo mayúsculas y minúsculas (en el Amphenol MS3476L20-41P, "N" y "n" son pines distintos).

## 7. Etapa 2 — Pantallas (carga por tablas)

### 7.1 Flujo sugerido
1. Biblioteca (partes y dispositivos necesarios)
2. Topología (nodos y segmentos con largos)
3. Conectores, de a uno: pieza, nodo y su pinout (cada pin: función, a dónde va, tipo de cable, color); los cables se crean desde el pin
4. Cables: la lista global, para revisar o cambiar varios a la vez
5. Splices, masas y componentes
6. Revisar chequeos

El orden no es obligatorio: un cable hacia un conector inexistente queda marcado como incompleto.

### 7.2 Estructura de la ventana
- **Barra lateral izquierda**: Biblioteca · Topología · Conectores · Cables · Splices · Chequeos
- **Área central**: tabla de la sección elegida
- **Panel derecho (inspector)**: detalle de lo seleccionado en cualquier pantalla (acá vive la consulta de pin)
- **Barra inferior**: contador de errores/advertencias siempre visible
- Cada pestaña **recuerda dónde estaba** (scroll, conector elegido, zoom del diagrama…): al salir queda abierta pero oculta y congelada, y al volver se pone al día con el proyecto.
- **Un solo campo numérico** (`components/NumberInput.tsx`): confirma al salir o con Enter, nunca con cada tecla. Guardando a cada tecla, un decimal con punto quedaba mal ("1.05" → 5) sin que se notara.
- **Nada "rebota"** al desplazarse más allá del borde (el rebote elástico de WebView2 con un touchpad de precisión dejaba franjas en blanco), y llegar al final de un panel no sigue desplazando el de afuera: `overscroll-behavior: none` en `styles/base.css`, **solo en lo que se desplaza hacia abajo** (la lista está ahí). Puesto a todo, la rueda no movía nada con el mouse sobre una celda, un campo o un nombre recortado.
- **Una sola tabla para toda la pantalla** (`components/DataTable.tsx`, `styles/tables.css`; Martin, 2026-12-22): las columnas se ensanchan arrastrando el borde de su título (doble clic: al ancho de su contenido), el título queda a la vista al bajar, lo que no entra se lee en el tooltip y Enter pasa a la fila de abajo. Las columnas que no se tocaron se reparten el lugar (`logic/columnWidths.ts`). Los anchos, también los del árbol, el Inspector y la lista de conectores (`components/SidePanel.tsx`), se recuerdan en la computadora (`platform/savedWidths.ts`): no son del arnés.
- **En la pestaña Connectors el árbol arranca cerrado**: repite la lista de conectores y le saca lugar al pinout. Se abre con su botón, y lo recuerda aparte de las demás pestañas.
- **La ventana abre como se la dejó** (tamaño, o maximizada; la primera vez, o si no entra en la pantalla, maximizada): `window_size.rs`, en `settings.json`.

### 7.3 Pantallas
- **Biblioteca**: una pestaña por tipo de parte y una para dispositivos. Arriba de cada una, el botón para cargar una parte nueva ("+ New connector"), que pide primero su nombre y su número de parte; el buscador mira también la descripción. **Las partes se buscan por el nombre** (Martin, 2026-12-15: acordarse del número era tedioso), acá y donde se elige una en el arnés, que es un desplegable en el que se escribe (`components/SearchSelect.tsx`): todas las palabras escritas, en cualquier orden, y primero lo que empieza así. El número de una parte con nombre se mira solo si ningún nombre coincide (`logic/partSearch.ts`). Al borrar una parte en uso (en el arnés abierto, o como contacto o tapón de conectores de la biblioteca) se dice quién la usa y se pregunta (`part_uses.rs`). No hay botón de guardar: la barra dice si lo cargado quedó guardado ("✓ All changes saved") o por qué no. Conectores: lista compacta (buscador, filtro por serie y por datos faltantes) + ficha del elegido (parte, contraparte en los dos sentidos, terminación, vías con la cara dibujada, imágenes, dónde se usa en el proyecto abierto). Generador de cavidades ("1 a 35, contacto tamaño 22"), que se aplica mientras se escribe, con edición individual. Carga de imágenes de vistas. Dispositivos: lista + ficha; cada conector del dispositivo (A, B…) con su carcasa del arnés y **todas sus vías listadas** para escribir nombre y función, la cara dibujada con el nombre de cada pin (clic en una vía va a su fila) y **pegado de la tabla del cliente** con elección de columnas y aviso de las filas que no corresponden a ninguna vía.
- **Topología**: tabla de segmentos (desde, hasta, largo, paso de trenzado, cobertura), que es lo que se carga, y debajo la de nodos y la vista de árbol en texto (ramas indentadas). Los nodos se eligen y se ven **por lo que tienen, con su número** ("Motor · node 1", "Breakout 2 · node 3"; un tramo, "S4 · Breakout 1 – Lambda"), acá y en toda lista donde se elige uno. Rechaza lazos.
- **Conectores** (carga principal del arnés, conector por conector): lista de conectores a la izquierda (pines usados, pendientes) y, del elegido, sus datos (ID, nombre, pieza o conector de dispositivo, dónde está, estado, terminación con su boot o termo — solo los de esa terminación —, interconexión, oculto) en una grilla alineada, y su **pinout editable**. "+ New connector" pide primero la pieza y el nombre (el mismo formulario que un extremo del diagrama, `NewConnectorForm.tsx`): una fila por vía — Función · Categoría (color sugerido) · Goes to · Tipo de cable · Color · Largo. Escribir en un pin vacío crea el cable; "Goes to" acepta `X4:2`, `SP1`, `G1` o el nombre de pin de un dispositivo (`PDM30 OUT11`), con una lista propia que muestra los destinos que contienen lo escrito en cualquier parte, por código o por nombre (`X3:r` o `motor:r` → `MOTOR:r`, por nombre; la vía con la misma mayúscula primero); los splices y masas también por su nombre (`SP1 · Bobinas pin 2`: se busca escribiendo parte del nombre). **Cada destino de la lista dice qué es** (Martin, 2026-12-22: había que ir al otro conector a mirarlo): la función de lo que tiene conectado y a dónde va ("SIGNAL → Coil 1:3"), el nombre de la vía en el dispositivo, o que está libre; y se busca también por eso ("damper"). Con el campo vacío, un clic ofrece primero las vías que esperan un cable con la misma función y después los conectores, que se abren en sus vías. Es el mismo campo en From/To de Wires y del Inspector (`components/EndInput.tsx`, `logic/goesTo.ts`). **Un pin puede tener varios cables** (sub-filas). Si el pin de destino tiene un solo cable y ese cable todavía no va a ningún lado, "Goes to" usa ese (con su función, categoría y color: el de este pin, si tampoco tenía destino, le completa lo que falte y se borra) en vez de crear un segundo; si ya va a algún lado, crea otro, que puede ser a propósito (Martin, 2026-12-14; `connectFromPin`, también al pegar un pinout y en From/To del Inspector). Al juntarlos queda el tipo de cable del destino y, si el de este pin era otro, se avisa; al pegar un pinout, lo que trae la fila (función, categoría, color, tipo de cable) gana sobre lo del cable que esperaba. **Duplicate** copia el conector elegido con su pinout (bobinas, inyectores iguales): los cables a splices, masas y componentes siguen ahí; los que van a un pin de otro conector quedan sin destino, para completarlos; la marca de fuente de las vías no se copia (la copia sigue unida a los mismos splices y sería otra fuente en paralelo). **"↓ next"** en un cable copia la fila tal cual a la próxima vía libre del mismo conector (función, categoría, tipo de cable, color y destino, salvo que el destino sea una vía), para cargar rápido cables iguales y corregir a mano lo que cambia ("INY Cil 1" → "INY Cil 2"; subir el número solo adivinaba mal). Un cable es uno solo: aparece en el pinout de sus dos puntas. El largo sale del recorrido ("auto") o se pone a mano desde el Inspector ("manual"). **Paste pinout…** pega la tabla de un conector desde un Excel o un PDF (una fila por vía): se elige qué es cada columna — Pin, Función, Categoría, Goes to, Tipo de cable, Color o se ignora; con encabezado se reconocen solas —, la vista previa dice qué vía toma cada fila ("new wire", "already wired", lo que no se reconoció) y cada fila hace lo mismo que escribirla a mano (la categoría trae su color sugerido; una celda vacía o "n/c" no cambia nada). Las vías que ya tienen cable no se tocan, salvo con "Replace what's already there" (cambia su primer cable). Las vías se copian de la biblioteca al poner el conector: si después cambian allá, el pinout lo avisa y las pone al día con un botón ("Update the pins"), conservando los cables de las que siguen. Por vía también se carga la referencia externa (en conectores de interconexión) y se ve el nombre de pin si es el conector de un dispositivo y la marca "source" si es la fuente de su circuito (se marca en el Inspector del cable). **Hoja de pinout con el mismo formato que las hojas actuales del taller** (pestaña Print): hoja apaisada, una tabla con un bloque por conector — Nombre · Pin · Función · Termina en (calculado) · Conector (el nombre de la parte y, más chico, su número) · Vista delantera (la vista lateral queda para más adelante) —, "n/c" en las vías sin cable, y "falta pinout y conector" en los pendientes (debajo del dibujo, si la pieza ya está elegida). **Primero los conectores grandes** (25 vías o más) y después los chicos, cada grupo en el orden del proyecto (Martin, 2026-12-17: mezclados no le gustaba). Sin huecos entre conectores: cada uno va **entero**, a continuación del anterior; si no entra en lo que queda de la hoja, se adelanta el próximo **de su mismo grupo** que sí entre y él va primero en la siguiente (Martin, 2026-12-15). Los altos se miden en pantalla (`components/PinoutTable.tsx`), no se estiman. Solo el que no entra en una hoja entera (el de motor, 61 vías) se parte en tramos, cada continuación en hoja nueva, y cada tramo repite nombre ("X1 (cont.)"), conector y vista, centrados. Los conectores de **25 vías o más** (ECU, motor, interconexión), cuyo dibujo en la columna no se lee, llevan además **al final de todo una hoja con sus vistas en grande**: delantera (lado de acople) y trasera (lado cables), una al lado de la otra (o una debajo de la otra si el conector es apaisado), con las vías con cable resaltadas; en su bloque, la nota "vistas en grande: al final". Calibre, color y largo van en la lista de corte.
- **Cables (wire list / TO-FROM)**: lista global (la carga principal es por conector, ver Conectores); tabla editable estilo planilla (ID, desde, hasta, tipo de señal, nombre, WireDef, color, recorrido calculado, largo con trenzado, margen, largo de corte, **consumo, protección y caída de tensión**; vacío muestra en gris el valor deducido, "4.2", y de dónde sale al pasar el mouse: la suma en SP1, su parte de los paralelos, la protección del circuito). Extremos por texto con autocompletado: `X1:12`, `SP3`, `G1`, o por nombre de pin de dispositivo (`PDM OUT11`).
- **Splices**: lista con tipo, ubicación y lo que une: la otra punta de cada cable ("Coil 1:1, Motor:EE"). Incluye masas y componentes. Acá se crean (con el próximo ID y la primera parte de la biblioteca de su tipo), se borran (sus cables quedan con ese extremo vacío) y **se carga todo lo suyo** (Martin, 2026-12-22): ID, nombre, parte y ubicación, que es una sola lista con los nodos y los tramos y, sobre un tramo, la distancia y desde qué punta. El Inspector tiene los mismos campos (`logic/placement.ts`).
- **Inspector**: muestra **y edita** lo seleccionado (el arnés, nodo, segmento, conector, masa, splice, componente, cable) con los mismos campos que las tablas; como edita el mismo proyecto, el resto de las vistas se actualiza solo. Los campos numéricos son angostos: adentro, vacíos, solo algo corto ("default", "auto" o el valor deducido, en gris); la explicación va en un **ícono de info** al lado, que la muestra al pasar el mouse (Martin, 2026-11-21: el texto largo adentro quedaba cortado). Las referencias externas de las vías se editan en la pantalla de Conectores.
  - cable seleccionado → recorrido por segmentos con sus largos, largo con trenzado + margen = largo de corte, **largo a mano**, grupo de trenzado, **consumo, protección, fuente** (una casilla por vía del cable: "X1:EE is the source", que sirve también para la vía por donde vuelve un retorno), **capacidad de su tipo de cable y caída** (la suya y desde la fuente, contra el límite del arnés).
  - pin seleccionado → función, cable(s), extremo opuesto, recorrido por segmentos, **net completa**, referencia externa si sale del arnés. Todo clickeable para navegar.
  - segmento seleccionado → cables que pasan, largo, diámetro estimado (bundle y final con coberturas) y termo sugerido.
  - al final, **los errores y advertencias de Checks de lo seleccionado** (conector, segmento, splice, masa, cable, nodo).
- **Costs**: una pestaña por tema — materiales con el costo y su total arriba (dice cuántas partes no tienen precio), largos de corte, termos, boots y moldes, calibre de salida de los splices.
- **Chequeos**: lista de errores/advertencias, **agrupada por verificación** ("Pending connectors (29)"), con los grupos de errores abiertos y los de advertencias cerrados; click lleva al elemento. Las filas con problemas se marcan en su tabla. Cada uno se puede **aceptar** ("Accept", o "Accept all" en un grupo) con una nota de por qué: queda en la sección **Accepted**, con su nota y "Restore", y no cuenta ni se marca en el diagrama ni en la barra de estado; en el Inspector se ve atenuado, con su nota (ver 12). Los cables sin tipo de señal a los que se les puede sugerir uno llevan un botón que lo pone ("Set 5V+", o "Set all" en el grupo), como si se eligiera a mano: con su color sugerido solo si el cable no tiene color. Los aceptados que ya no aparecen se listan aparte ("No longer found"), para borrarlos: si el mismo texto volviera, se aceptaría solo.
- **Manual** (pedido de Martin, 2026-12-06, para que un compañero pueda usar el programa): última pestaña, se lee sin ningún proyecto abierto. Índice a la izquierda y 13 capítulos en una sola página, con botones que llevan a cada pestaña; en castellano, con los botones nombrados como se ven (en inglés), y capturas del arnés de ejemplo. El texto está en `src/screens/manual/chapters.tsx`: **al cambiar una pantalla, se actualiza su capítulo** (y la captura, en `src/assets/manual/`).

### 7.4 Etiquetas
- **Conector**: su nombre descriptivo (ej. "Optica Derecha", "Sensor presión freno").
- **Arnés**: en el conector principal, nombre + código del arnés.
- **Cable**: opcional.
- El programa genera la lista de etiquetas para imprimir.
- Se imprimen con una impresora de etiquetas termocontraíbles. **No es crucial**: alcanza con exportar la lista (CSV/texto) para cargarla en el software de la impresora. Sin integración directa con la impresora.

---

## 8. Etapa 3 — Lista de corte, BOM y costos

### 8.1 Lista de corte (para el taller)
- Un renglón por cable: ID, función, WireDef (calibre, tipo, color), desde → hasta, por nombre (ej. "Damper FL:2 → ECU:47"), largo de segmentos, margen aplicado, **largo de corte final**, grupo de trenzado.
- Sin largo de pelado (es conocimiento del taller).
- **Dividida por conector** (pedido de Martin: si no, es confusa a la vista). Cada cable aparece una sola vez, bajo el conector de su extremo que no es el principal (X1:1 → X2:1 va con X2); los que no tocan ningún conector, en "Other" al final. Opción **por tramo entre dos puntos** ("Group by: Connector to connector"): un bloque por par de extremos del cable — "X1 · ECU A ↔ X3 · MOTOR"; una masa, componente o punta suelta cuenta como punto (suelta en el nodo de un conector cuenta como ese conector: llega hasta él aunque no se conecte), y una punta en un splice cuenta como lo que hay del otro lado del splice (lo de "Termina en": el cable se corta de conector a conector y la unión se hace después; si son varios, el primero —el principal—: un splice que une X1 con X2 y X3 da los tramos "X1 ↔ X2" y "X1 ↔ X3", y el cable de X1 al splice va en el primero) —, sin importar el sentido; el principal primero, después los conectores en el orden del proyecto y al final splices y masas (estos bloques no llevan el termo). Dentro de cada bloque: por pin (defecto), por tipo de cable y color (cortar de corrido del mismo rollo: un rollo es de un color) o por largo. Opción **sin nombres** ("Hide names"): dentro de cada bloque, los cables del mismo tipo, color, largo de corte y trenzado van en un renglón con la cantidad ("22 AWG M22759/32 · blue · 1250 · × 5"), sin ID, función ni extremos. Los grupos de trenzado aparecen juntos, en el bloque de su primer cable. Un **cable comprado** (WC) va en un solo renglón, con su largo de corte, y sus conductores debajo (función, color, desde → hasta), en el bloque de su primer conductor. Cada bloque indica el **termocontraíble del tramo que llega al conector** en medida nominal (1/8", 3/16", 1/4"…): el asignado al segmento o el sugerido por el cálculo (sección 9.2). El **color va en palabras** (la hoja se imprime en blanco y negro).
- **Totales por tipo de cable**: metros necesarios de cada WireDef.
- **Lista de corte de coberturas**: un tramo de termocontraíble por segmento con cables (el asignado, o el sugerido), largo = segmento − patas de boots/moldes en sus puntas + solape sobre cada pata (sección 9.2); y la lista de lo que va en cada punta (boots, moldes en T, piezas de termo con adhesivo). Va al final de la hoja de corte.
- Los extremos de cable en el conector de un dispositivo llevan el nombre del pin ("X9:A6 OUT11").

### 8.2 BOM (lista de materiales)
- Agrupado por categoría: conectores, contactos, tapones, splices, componentes, cables (m; un cable comprado cuenta una vez, del largo de su conductor más largo), coberturas (m, de la lista de corte de coberturas), accesorios (boots y moldes elegidos), etiquetas. Las piezas de termo con adhesivo suman su largo: el cargado en el ConnectorDef (conectores) o en el nodo (breakouts).
- Por parte: nombre y número de parte, cantidad necesaria, repuesto (% configurable), **cantidad a comprar redondeada al pack** (sirve para el pedido aunque no se cobre así), precio unitario, subtotal, fecha del precio.
- Sin umbral automático de desactualización: la fecha del precio se muestra siempre, y Martin decide cuándo recotizar una parte (ver sección 13).

### 8.3 Costos y presupuesto
- Materiales (sobre lo usado, u opcionalmente sobre lo comprado) + mano de obra (horas × valor hora) + markup opcional (0% por defecto).
- Total en USD, con desglose por categoría.
- **Presupuesto con BOM completo** por ahora (a revisar con quien hace las ventas).

---

## 9. Etapa 4 — Diámetros, termocontraíble y moldes

### 9.1 Forma de armado (supuesto del cálculo)
El arnés se arma tramo por tramo: se insertan los cables, se trenza, se coloca el termo de ese tramo y se sigue. Por eso el termocontraíble **nunca tiene que pasar por una parte más gruesa** para llegar a su lugar.

### 9.2 Termocontraíble del segmento
Sirve si:
1. **Contraído ≤ D_bundle** del segmento (para que apriete).
2. **Suministrado ≥ D_bundle del segmento** + margen.

El programa sugiere el tamaño más chico que cumple, muestra alternativas y avisa si ninguno de la biblioteca sirve. Para un tramo solo se sugieren termos **sin adhesivo** (el con adhesivo es la pieza corta de una punta, 9.3); si se asigna uno con adhesivo a mano, igual se chequea.

**Largo a cortar** = largo del segmento − largo de las patas de boots/moldes en sus puntas + solape.

**Solape** (configurable):
- Termo con adhesivo: **20 a 40 mm** (valor por defecto: 30 mm).
- Moldes (boots, T): mayor; se define por parte en el AccessoryDef (valor a completar al cargar cada molde).

### 9.3 Terminación en conectores
- **Boot** (recto / 90°), típico en conectores principales (motor, interconexión): se chequea que calce con la serie/carcasa del conector y que el lado cable cumpla el mismo criterio que el termo contra el diámetro del bundle a la salida del conector.
- **Termo con adhesivo**, típico en conectores chicos: pieza corta aparte que tiene que **pasar por la parte trasera del conector** (diámetro trasero del ConnectorDef) y **contraer hasta el diámetro del bundle**.
- **Nada**.

### 9.4 Terminación en breakouts
- **Molde en T**: cada pata se chequea contra el diámetro del segmento que sale por ella.
- **Boot recto**: la boca grande en el breakout; por la punta chica salen uno o varios tramos (se eligen), que se chequean juntos contra el lado cable con el diámetro de todos sus cables en un mazo, √(Σ D²) (mismo criterio que el termo); su pata se descuenta del termo de cada uno de esos tramos.
- **Termo con adhesivo** sobre la unión: dimensionado según la rama más gruesa que cubre.
- **Nada**.

### 9.5 Salida
- Por segmento: D_bundle, diámetro final con coberturas, termo sugerido y alternativas.
- Por conector y por breakout: terminación y parte sugerida.
- Advertencias si nada de la biblioteca sirve.
- Alimenta el BOM y la lista de corte de coberturas (etapa 3).

---

## 10. Etapa 5 — Editor visual

### 10.1 Principio
El gráfico es **otra vista de los mismos datos**. Editar en el gráfico actualiza las tablas y viceversa; nunca se desincronizan.

### 10.2 Diagrama de armado (vista física)
El arnés se arma sobre una mesa a partir de un diagrama con medidas (hoy hecho a mano). Este diagrama lo reemplaza.
- **No escalado por defecto**: esquema libre, acomodado a gusto (estilo el croquis de la hoja WRC).
- **Opción "a escala"**: la curva de cada segmento mide su largo real (`logic/diagramScale.ts`). Se conserva el acomodo del dibujo libre: cada nodo en su fila, avanzando lo que el largo pida. Al mover un nodo va al lugar más cercano al cursor que su largo permite, y su rama lo acompaña; se guarda el dibujo libre con la fila nueva (o del otro lado, a la misma distancia, si se lo cruzó). **Al armar el arnés a escala no se mueve nada solo** (Martin, 2026-12-22): la escala se elige al activarla y queda fija hasta tocar "Adjust the scale", que aparece si algún largo ya no se ve bien (o "Auto layout"); una rama nueva toma el largo con el que se la dibujó (de a 10 mm, para corregirlo después), así queda donde se la soltó. La vista solo se aleja, lo justo, si un largo nuevo saca de la pantalla algo que se veía.
- Cada conector se dibuja **como se ve apoyado en la mesa, desde arriba, con la traba a la vista** (`logic/connectorSilhouette.ts`): la forma y el color de su familia (Deutsch gris con la cuña naranja, fichas negras, termocupla amarilla, circulares de metal con su tuerca o su brida) y el ancho de sus vías, que sale de la cara dibujada. Las masas, como un ojal; una familia sin dibujo propio, una ficha gris; un extremo sin conector asignado, solo el contorno. Es para reconocerlo, no un plano. **Los cables salen siempre por atrás del conector**, que mira hacia el tramo que le llega.
- Al lado, el **nombre** (lo principal: es lo que se lee en la mesa), el **símbolo según género** y debajo el ID y si está pendiente. Sin nombre, el ID arriba. La hoja de armado impresa lleva los mismos datos en un recuadro.
- Breakouts como nodos chicos, con su número y el indicador de molde en T / termo con adhesivo.
- Segmentos **como se ven en la mesa** (Martin, 2026-12-15): con su grosor real (1,2 px por mm de diámetro; a escala, la misma escala que los largos, también para los conectores), **negros si tienen un termo asignado, con los cables trenzados en sus colores si no**, y punteados si todavía no pasa ningún cable. Son curvas (`logic/diagramPath.ts`): la rama sale siguiendo el tronco y llega derecha a la parte de atrás del conector. Al lado, el **largo** y el diámetro estimado.
- En cada punta, la pieza que lleva (boot, molde o termo con adhesivo). Los tramos de la punta de un boot de breakout salen juntos por él; si alguno es muy corto, el boot se dibuja más corto.
- Splices (en su posición sobre el segmento), masas y componentes con símbolo propio.
- **Distancia acumulada opcional** desde el conector principal hasta cada breakout, conector y masa (ej. "a 450 mm de X1"), para marcar en la mesa desde un único punto de referencia.
- Conectores pendientes ("pending" al lado del ID) y elementos con errores (un punto de color), marcados.
- Imprimible (hoja de armado, etapa 6). En una sola A4 el dibujo entero no se lee, así que por defecto se imprime **como la hoja a mano del taller**:
  - **Vista general**: el esqueleto del arnés — conector principal y breakouts numerados (1, 2, 3…; en cada breakout la rama más grande se numera última, así el tronco queda en línea y las laterales bajan), con el largo y el termo de cada tramo y la distancia desde el principal — y, debajo, **una lista por breakout** con cada salida: nombre, ID, largo, número de parte del conector y termo.
  - **Un dibujo por breakout**, a continuación de la vista general y los que entren en cada hoja, sin cortar ninguno (Martin, 2026-12-15: uno por hoja dejaba casi todo el papel en blanco): el tramo que llega ("from 1 · 290 mm") y sus salidas en abanico, con letra de mesa: largo y termo de cada tramo, y en cada conector nombre, pieza, terminación y distancia desde el principal. Las salidas a otro breakout remiten a su dibujo. Las que salen **hacia atrás** van a la izquierda del breakout, arriba y abajo del tramo que llega, como en el diagrama de armado (en la lista, con "←"); hacia atrás es lo que en el diagrama está del mismo lado que el tramo que llega (sin posiciones en el diagrama, la marca del tramo); la terminación del breakout va sobre su número.
  - Opción "Whole harness on one sheet": la vista general y los breakouts en **un solo dibujo** (pedido de Martin; antes era una copia del diagrama): el conector principal, el tronco con los breakouts numerados y, en cada breakout, sus salidas en abanico con el recuadro de cada conector, como en el suyo; un breakout que sale de otro abre su abanico en la punta de ese tramo, y uno que sale hacia atrás de otro (raro) se dibuja aparte, debajo.
  - Opción **"As in the Diagram tab"** (Martin, 2026-12-21): el diagrama tal cual se ve en la pestaña Diagram (el dibujo libre, con las mismas piezas, colores y grosores), sin botones, selección, marcas de Checks ni splices (Martin no los quiere en la hoja), encuadrado en la hoja (`components/diagram/DiagramSheet.tsx`, con las piezas del dibujo que usa la pestaña).
  - Los dibujos de armado van a **escala fija** (0,15 mm por unidad del dibujo, la misma letra en todos) y se achican solo si no entran en la hoja: estirados a todo el ancho, con pocos elementos la letra quedaba enorme.

### 10.3 Vista esquemática pin a pin
- **Generada automáticamente** desde los datos (no se dibuja a mano): conectores como bloques con su lista de pines, líneas pin a pin, splices como puntos de unión.
- Colores según el tipo de señal.
- Crear un cable arrastrando de un pin a otro (crea el mismo registro que la tabla de cables).
- Muestra solo los pines usados por defecto (opción para ver todos). Acomodo automático (principal a la izquierda, uniones en el medio, resto a la derecha, ordenado para minimizar cruces) hasta que el usuario mueve un bloque: ahí **se guarda con el proyecto** dónde quedó cada uno (`Project.schematic_layout`, formato 5) y no se mueven solos cuando cambian los datos; un bloque nuevo va donde lo pone el automático. "Re-arrange" vuelve al automático.
- **Filtro de cables** para revisar una función: texto (ID, nombre, etiqueta, color o tipo de señal: "5V", "W012", "red") y botones con los tipos de señal de la biblioteca. Quedan solo esos cables, los pines donde llegan y los bloques que tocan, acomodados entre ellos (compacto; si el principal no tiene ninguno, va a la izquierda el conector con más); los bloques que el usuario ya ubicó siguen en su lugar. Mover un bloque con el filtro puesto guarda solo ese. Al cambiar el filtro (texto, tipo de señal o color de la leyenda) la vista se ajusta a lo que queda, sin agrandar más que el tamaño real.
- **Foco**: elegir un conector, splice o masa resalta sus cables y apaga el resto; elegir un cable, su net. **Lado de salida**: el botón del encabezado de cada bloque elige por qué lado salen todos sus cables (automático, mirando al otro bloque → derecha → izquierda); se guarda con la posición (`SchematicPlace.side`). **Leyenda** (abajo a la derecha): los colores de los cables que deja el resto del filtro (texto y tipo de señal) con sus tipos de señal y cuántos son; un clic deja solo los de ese color exacto ("red" no trae "red/white"; sin distinguir mayúsculas: "red" y "RED" son el mismo color, también en la lista de corte sin nombres) y los demás colores siguen en la lista, así se pasa de uno a otro con un clic; otro clic en el elegido, o la "×" del color que aparece junto a los filtros, vuelve a todos.
- **Hoja en Print** ("Schematic"): el mismo dibujo, fijo, en una hoja apaisada, con el mismo filtro (tipo de señal y texto) y la leyenda debajo; acomodo compacto (automático para esos cables, por defecto) o tal cual quedó en la pestaña. Para revisar una función con el téster (los 12V+, las masas).

### 10.4 Interacción (ambas vistas)
- Crear: arrastrar el "+" de un nodo a un lugar vacío (rama nueva) o a otro nodo (segmento, si no cierra un lazo); partir un segmento para insertar un breakout; doble click en la etiqueta de un segmento para editar su largo; Supr para borrar (lo que tiene conector/masa/splice se borra desde su tabla).
- Doble click en un extremo sin conector: se le asigna una parte de la biblioteca y un nombre.
- Clic en un pin → **se resalta en el dibujo el recorrido del cable y toda la net**; el inspector muestra el detalle.
- Clic en un segmento → cables que pasan y diámetro.
- Doble clic en un conector → una ventana con su vista frontal y su **pinout editable**, el mismo de la pestaña Conectores (`components/ConnectorPinout.tsx`); se abre también al asignarle la parte a un extremo. Se cierra con "Done", la ×, Esc o un clic afuera. La vista frontal no se muestra en el dibujo general.
- **Layout automático** del árbol cuando el arnés se cargó por tablas; después se acomoda a mano. Un tramo que sale hacia atrás va una columna antes, debajo; marcarlo así con el diagrama ya acomodado refleja su rama hacia atrás respecto del tramo que llega al breakout y, si quedaría encima de ese tramo, la corre una fila arriba o abajo.
- La posición de cada elemento se guarda en su `Node` (`diagram_x`/`diagram_y`); sin posición, se ubica con el layout automático. Al primer arrastre, o al agregar o sacar algo en el diagrama, se fijan todas: si no, una rama nueva corría las demás.

### 10.5 Tecnología
- **React Flow** para el editor de nodos/conexiones (arrastrar, conectar, zoom, selección; renderiza en SVG, facilita exportar/imprimir).
- Layout automático propio de árbol (una columna por nivel, una fila por rama final), sin librería: elkjs se probó y se descartó (ver bitácora).
- Segmentos como curvas de Bézier que calcula el programa (no se acomodan a mano). Cada tramo se dibuja relativo a su comienzo, así al mover una rama solo se traslada.

---

## 11. Consultas

- **Consulta de pin**: función, dónde termina el cable, por qué segmentos pasa y, si forma parte de una unión, todos los pines unidos (net). En conectores de interconexión o destinos externos se detiene y muestra la referencia externa.
- **Consulta inversa por segmento**: todos los cables que pasan por él.

---

## 12. Chequeos automáticos (DRC)

**Errores**
- **Parte que la biblioteca abierta no tiene** (se borró, o es otra biblioteca): un error por parte, con quiénes la usan; en la lista de materiales va como "Missing part". Una parte con el mismo número pero de otro tipo cuenta como que falta; una del mismo tipo y otra pieza todavía no se distingue (ver 14).
- Calibre fuera del rango del contacto; sección total fuera de rango cuando hay varios cables en una cavidad.
- Splice con más cables o calibre fuera de lo que admite su SpliceDef.
- Cables sin extremo o sin recorrido posible.
- Pines duplicados.
- (Advertencia) Dos conectores, splices o masas con el mismo nombre: es como se los reconoce (sección 6).
- Consumo mayor que la capacidad del cable donde pasa o que la corriente máxima del contacto (5.5).
- Ambiente del arnés igual o mayor que la temperatura máxima de un cable con corriente (5.5).
- Intento de crear un lazo en la topología (se rechaza).

**Aceptados** (Martin, 2026-11-26): un error o aviso que se sabe y está bien para el arnés (el 18 AWG crimpado en contactos de 24–20, la punta doblada de los knock, un termo más holgado) se acepta con una nota y se guarda en el arnés (`accepted_findings`, formato 10). Se reconoce por su **texto exacto**: si cambia (otro valor, otro nombre), vuelve a contar. Los que impiden guardar (referencias rotas) no se pueden aceptar: lo decide el núcleo (`Finding.acceptable`).

**Advertencias**
- Cavidades sin usar sin tapón (un aviso por conector).
- Vías con cable sin contacto (el ConnectorDef no tiene contacto cargado; no aplica a los marcados sin contactos aparte).
- Cables de una misma net con distinta función.
- **Datos que parecen errores de carga**: en un mismo circuito, un nombre igual a otro salvo por un número ("13V+ WG" entre los "12V+ WG": el que menos se repite, o con empate el que no es del primer cable); cable sin nombre; cable sin tipo de señal cuando se puede sugerir uno (el de los cables con el mismo nombre, si no el del resto de su circuito, si no el que aparece en su nombre). Los que no se pueden adivinar no se avisan.
- Margen de corte menor al mínimo por trenzado.
- Cable con 0 mm de corte sin largo a mano: dice si es porque algún tramo de su recorrido todavía no tiene largo, o porque sus dos puntas están en el mismo lugar (un splice en el nodo de su conector).
- Splice o componente sobre un segmento a más distancia que el largo del tramo (o negativa), o medido desde un nodo que no es punta del tramo.
- Pin con varios destinos → **sugerir splice** (o validar que entren en el contacto).
- Conectores o dispositivos en estado **pendiente**.
- Arnés con conectores pero sin **conector principal** elegido (las hojas de armado no saben dónde arranca ni miden distancias).
- Ningún termo, boot o molde de la biblioteca sirve para un segmento, conector o breakout; boot recto de breakout sin tramos elegidos para su punta chica.
- Conector con termo con adhesivo sin diámetro trasero cargado en el ConnectorDef.
- **Carga eléctrica** (5.5): protección mayor que la capacidad del cable o del contacto; caída de tensión en una carga mayor que el límite del arnés; en un splice con consumo: sin fuente marcada en su circuito, corriente que le llega por dos lados, cables que salen sin consumo, paralelos sin su parte ni resistencia para repartirla, o corrientes que no cierran; vía con varios cables a la que la corriente llega por un cable sin consumo; tipo de cable con menos de 30 °C de margen sobre el ambiente (fuera de las curvas); cables que parecen de potencia sin consumo en un mazo con corriente (un solo aviso); parte de la biblioteca sin corriente al aire, temperatura máxima o resistencia cuando hace falta para chequear (un aviso por parte).

---

## 13. Decisiones cerradas

| Pregunta | Decisión |
|---|---|
| Alcance del proyecto | Un arnés por proyecto. Conectores de interconexión (entre arneses) como conectores con referencia externa y campo "enchufa con". No se les dice "interco": en TC2000 esa palabra ya significa intercomunicador. |
| Topología | Solo árbol en la primera versión. Se valida al conectar segmentos. El modelo de nodos/segmentos es general, así que se podrían admitir lazos a futuro. |
| Función del cable | Tipo de señal (con color sugerido configurable) + nombre específico. Por cable, con aviso si cables de la misma net difieren. |
| Colores | Configurables por tipo de señal; sin norma. Modificables cable por cable. |
| Splices | En un nodo o sobre un segmento a X mm de un extremo. Sobre un segmento: largo real (derecho hacia el extremo de referencia) y el tramo partido en pedazos para diámetro, trenzado y capacidad; decidido con Martin el 2026-11-19. |
| Varios cables por cavidad | Permitido, validando sección total contra el contacto. |
| Nomenclatura | ID corto automático (X, W, SP, G, R/D, S) + nombre descriptivo; prefijos configurables. Conectores, splices, masas y componentes se muestran por su nombre (el ID en su columna; en las hojas, solo el nombre): Martin, 2026-11-26. |
| Género del conector | Dato del ConnectorDef, fuera del ID, siempre visible; en el editor gráfico se dibuja distinto. |
| Dispositivos | DeviceDef en la biblioteca con pines nombrados; pines en paralelo = mismo nombre en dos vías. |
| Trenzados del taller | Entidad TwistGroup (con blindaje opcional). |
| Margen de corte | Porcentaje en tres niveles (proyecto / tipo de cable / cable) + mínimo por trenzado. |
| Mano de obra | Horas × valor hora, a nivel proyecto. |
| Costo de materiales | Sobre lo usado; opción sobre lo comprado. El BOM igual muestra cantidad a comprar por pack. |
| Markup | Opcional, 0% por defecto. |
| Moneda | Siempre USD. |
| Presupuesto | BOM completo por ahora. |
| Largo de pelado | No se incluye. |
| Inventario/stock | Fuera de alcance por ahora; a futuro. |
| Coberturas | Termocontraíble Raychem, con o sin adhesivo. |
| Terminación en conectores | Boot (recto/90°), termo con adhesivo o nada; elegible por conector, con sugerencia desde la biblioteca. |
| Terminación en breakouts | Molde en T, termo con adhesivo, boot recto (boca grande del lado con más cables; por la punta chica, uno o varios tramos elegidos) o nada; elegible por nodo. |
| Colocación del termo | Tramo por tramo; el suministrado solo contempla el diámetro de su propio segmento. |
| Factor de llenado | 0,75 inicial, a calibrar. |
| Diagrama de armado | No escalado, con medidas; reemplaza el diagrama a mano. Distancia acumulada opcional. |
| Vista pin a pin | Sí, generada automáticamente. |
| Vista realista/3D | A futuro. |
| Etiquetas | Impresora de etiquetas termocontraíbles; solo exportar lista (CSV/texto). No crucial. |
| Solape | Termo con adhesivo 20–40 mm (defecto 30 mm); moldes, por parte. |
| Paso de trenzado | A ojo en el taller; por defecto 8 × D_bundle (conservador), configurable. |
| Concéntrico | Opcional, con y sin fillers. |
| Precios desactualizados | Sin umbral automático por días: se muestra la fecha del precio y Martin decide cuándo recotizar. |
| Revisiones | Dentro del archivo del arnés (copia entera por revisión, formato 6), con comparación contra una revisión, el arnés abierto u otro archivo; solo en pantalla por ahora. Elegido por Martin el 2026-11-12 sobre "un archivo por revisión". |
| Carga eléctrica | Consumo y protección por cable, la suma en los splices la hace el programa, capacidades por defecto investigadas (FAA AC 43.13-1B y hojas de fabricante), caída máxima 0,5 V configurable por arnés. Decidido con Martin el 2026-11-16. El sentido de la corriente sale de la **fuente marcada por vía** (las masas cuentan solas), no se deduce: elegido por Martin el 2026-11-18. La capacidad de cada cable se calcula **según su mazo y la temperatura del arnés** (FAA / AS50881), con el % de carga por cantidad de cables con corriente: 2026-11-19. |
| Calibre mínimo de salida de un splice | Suma de la sección (mm²) de los cables que entran, redondeada al calibre más fino del catálogo de cables que la cubre (no una fórmula AWG abstracta: solo calibres que existen en la biblioteca). |

---

## 14. Pendientes

**Se definen con el uso (arrancan con valor por defecto):**
- Calibrar el factor de llenado midiendo bundles reales (inicial 0,75).
- Margen del suministrado del termo sobre el diámetro del bundle.
- Porcentaje de repuesto por categoría (contactos, etc.).
- Solape de cada molde (se carga por parte).

**Se resuelven durante la implementación:**
- Heurística de acomodamiento sin fillers (etapa 7).
- Extensión y estructura interna del archivo de proyecto.
- Identidad de las partes entre bibliotecas: el arnés guarda el número interno de cada parte, así que con otra biblioteca puede tomar otra pieza del mismo tipo sin avisar.
