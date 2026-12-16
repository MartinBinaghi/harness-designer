-- Datos de un proyecto (= un arnés). Ver ../../CLAUDE.md sección 4.2.
-- Los *_library_part_id referencian filas de la biblioteca (archivo separado,
-- ver library.sql); SQLite no valida foreign keys entre archivos, la
-- integridad se resuelve en la capa de aplicación.

CREATE TABLE IF NOT EXISTS project (
    id                          INTEGER PRIMARY KEY CHECK (id = 1),
    name                        TEXT NOT NULL,
    harness_code                TEXT NOT NULL,
    client                      TEXT,
    revision                    TEXT,
    main_connector_instance_id  INTEGER,
    markup_pct                  REAL NOT NULL DEFAULT 0,
    default_cut_margin_pct      REAL NOT NULL DEFAULT 10,
    default_twist_pitch_factor  REAL NOT NULL DEFAULT 8,
    fill_factor                 REAL NOT NULL DEFAULT 0.75,
    labor_hours                 REAL NOT NULL DEFAULT 0,
    labor_rate_usd              REAL NOT NULL DEFAULT 0,
    -- materiales sobre lo comprado (packs completos) en vez de lo usado
    cost_on_purchased           INTEGER NOT NULL DEFAULT 0,
    -- repuesto por categoría de parte, JSON {"contact": 10, ...} (%)
    spare_pcts                  TEXT NOT NULL DEFAULT '{}',
    -- largos de corte redondeados hacia arriba a este múltiplo (mm); NULL = sin redondeo
    cut_round_mm                REAL,
    -- dónde dejó el usuario cada bloque del esquema, JSON {"c12": {"x": …, "y": …, "side": "L"}, ...}
    -- (c conector, s splice, g masa, r componente; side opcional); sin entrada = acomodo automático
    schematic_layout            TEXT NOT NULL DEFAULT '{}',
    -- caída de tensión máxima de un circuito (V) antes de que Checks avise;
    -- 0,5 V para 14 V con carga continua (FAA AC 43.13-1B, tabla 11-6)
    voltage_drop_limit_v        REAL NOT NULL DEFAULT 0.5 CHECK (voltage_drop_limit_v > 0),
    -- temperatura del aire alrededor del arnés en uso (°C), para la capacidad
    -- de los cables: 70 °C por defecto (la de la tabla de la FAA)
    ambient_temperature_c       REAL NOT NULL DEFAULT 70 CHECK (ambient_temperature_c > -60),
    -- el arnés sobre el plano del auto, JSON (model/plan.rs, CarView): el plano (su
    -- imagen va en plan_images), dónde está cada nodo y por dónde dobla cada tramo, en mm
    car_view                    TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS nodes (
    id                          INTEGER PRIMARY KEY,
    kind                        TEXT NOT NULL CHECK (kind IN ('connector_end', 'breakout', 'splice_point', 'ground_point')),
    -- terminación solo aplica a breakouts
    termination                 TEXT CHECK (termination IN ('t_mold', 'adhesive_heatshrink', 'boot_straight', 'none')),
    -- t_mold_defs si termination = 't_mold', covering_defs si 'adhesive_heatshrink',
    -- accessory_defs si 'boot_straight'
    termination_library_part_id INTEGER,
    -- posición en el diagrama de armado (no escalado); NULL hasta acomodarlo
    diagram_x                   REAL,
    diagram_y                   REAL,
    -- largo de la pieza de termo con adhesivo sobre el breakout (mm; solo para BOM/costo)
    adhesive_heatshrink_length_mm REAL
);

CREATE TABLE IF NOT EXISTS segments (
    id                          INTEGER PRIMARY KEY,
    node_a_id                   INTEGER NOT NULL REFERENCES nodes(id),
    node_b_id                   INTEGER NOT NULL REFERENCES nodes(id),
    length_mm                   REAL NOT NULL,
    twist_pitch_mm              REAL,
    covering_library_part_id    INTEGER,
    -- sale del breakout hacia atrás (hacia el conector principal, al lado del
    -- tramo que llega) en vez de hacia adelante: diagrama y hoja de armado
    leaves_backward             INTEGER NOT NULL DEFAULT 0 CHECK (leaves_backward IN (0, 1))
);

-- Con boot recto en un breakout: los tramos que salen por su lado cable (la
-- punta chica, que los aprieta juntos); los demás salen por la boca grande.
CREATE TABLE IF NOT EXISTS node_boot_segments (
    node_id                     INTEGER NOT NULL REFERENCES nodes(id),
    segment_id                  INTEGER NOT NULL REFERENCES segments(id),
    PRIMARY KEY (node_id, segment_id)
);

CREATE TABLE IF NOT EXISTS connector_instances (
    id                          INTEGER PRIMARY KEY,
    short_id                    TEXT NOT NULL UNIQUE,
    name                        TEXT NOT NULL,
    library_part_id             INTEGER NOT NULL,
    -- conector de un dispositivo de la biblioteca (device_def_connectors.id): nombres de pin
    device_connector_id         INTEGER,
    node_id                     INTEGER NOT NULL REFERENCES nodes(id),
    termination                 TEXT CHECK (termination IN ('boot_straight', 'boot_90', 'adhesive_heatshrink', 'none')),
    -- accessory_defs si termination es boot_straight/boot_90, covering_defs si es adhesive_heatshrink
    termination_library_part_id INTEGER,
    backshell_library_part_id   INTEGER,
    status                      TEXT NOT NULL DEFAULT 'complete' CHECK (status IN ('complete', 'pending')),
    is_interconnect             INTEGER NOT NULL DEFAULT 0 CHECK (is_interconnect IN (0, 1)),
    mates_with                  TEXT
);

CREATE TABLE IF NOT EXISTS cavity_assignments (
    id                          INTEGER PRIMARY KEY,
    connector_instance_id       INTEGER NOT NULL REFERENCES connector_instances(id) ON DELETE CASCADE,
    cavity_id                   TEXT NOT NULL,
    -- contacto y tapón: del connector_def de la biblioteca, no por vía
    external_reference          TEXT,
    -- la vía es la fuente de su circuito (salida del PDM, pin que trae el 12V
    -- de otro arnés) o donde vuelve un retorno: ver calc/electrical.rs
    is_source                   INTEGER NOT NULL DEFAULT 0 CHECK (is_source IN (0, 1)),
    UNIQUE (connector_instance_id, cavity_id)
);

CREATE TABLE IF NOT EXISTS ground_points (
    id                          INTEGER PRIMARY KEY,
    short_id                    TEXT NOT NULL UNIQUE,
    name                        TEXT NOT NULL,
    terminal_library_part_id    INTEGER,
    node_id                     INTEGER NOT NULL REFERENCES nodes(id)
);

CREATE TABLE IF NOT EXISTS splice_instances (
    id                      INTEGER PRIMARY KEY,
    short_id                TEXT NOT NULL UNIQUE,
    library_part_id         INTEGER NOT NULL,
    node_id                 INTEGER REFERENCES nodes(id),
    segment_id              INTEGER REFERENCES segments(id),
    offset_from_end_mm      REAL,
    offset_from_node_id     INTEGER REFERENCES nodes(id),
    name                    TEXT NOT NULL DEFAULT '',
    CHECK (
        (node_id IS NOT NULL AND segment_id IS NULL)
        OR (node_id IS NULL AND segment_id IS NOT NULL)
    )
);

-- Ubicación física, mismo patrón que splice_instances: en un nodo, o sobre un
-- segmento a X mm de uno de sus extremos.
CREATE TABLE IF NOT EXISTS component_instances (
    id                  INTEGER PRIMARY KEY,
    short_id             TEXT NOT NULL UNIQUE,
    name                 TEXT NOT NULL,
    library_part_id      INTEGER NOT NULL,
    node_id              INTEGER REFERENCES nodes(id),
    segment_id           INTEGER REFERENCES segments(id),
    offset_from_end_mm   REAL,
    offset_from_node_id  INTEGER REFERENCES nodes(id),
    CHECK (
        (node_id IS NOT NULL AND segment_id IS NULL)
        OR (node_id IS NULL AND segment_id IS NOT NULL)
    )
);

-- Cable comprado de varios conductores (par trenzado, multipolar): sus
-- conductores son cables del arnés (wire_instances.cable_instance_id), pero se
-- corta y se compra una vez (plan 4.1, WireDef con conductores).
CREATE TABLE IF NOT EXISTS cable_instances (
    id                  INTEGER PRIMARY KEY,
    short_id            TEXT NOT NULL UNIQUE,
    library_part_id     INTEGER NOT NULL
);

-- Cada extremo de cable apunta a UNA ubicación (cavidad, splice, masa o
-- componente), según end_x_kind; 'loose' = queda suelto en un nodo (no se
-- conecta, pero llega hasta ahí: tiene recorrido y largo).
CREATE TABLE IF NOT EXISTS wire_instances (
    id                              INTEGER PRIMARY KEY,
    short_id                        TEXT NOT NULL UNIQUE,
    library_part_id                 INTEGER NOT NULL,
    color                            TEXT,
    signal_type_id                   INTEGER,
    specific_name                    TEXT,
    manual_cut_margin_pct            REAL,
    manual_length_mm                 REAL,   -- largo de corte a mano: manda sobre el calculado
    label                            TEXT,
    cable_instance_id                INTEGER REFERENCES cable_instances(id),   -- conductor de un cable comprado
    -- carga eléctrica (A): consumo real de lo que alimenta (caída de tensión) y
    -- límite de la protección que lo alimenta (canal del PDM, fusible), para
    -- chequear que el cable y el contacto lo aguanten
    load_current_a                   REAL CHECK (load_current_a >= 0),
    protection_current_a             REAL CHECK (protection_current_a > 0),

    end_a_kind                       TEXT NOT NULL CHECK (end_a_kind IN ('cavity', 'splice', 'ground', 'component', 'loose')),
    end_a_cavity_assignment_id       INTEGER REFERENCES cavity_assignments(id),
    end_a_splice_id                  INTEGER REFERENCES splice_instances(id),
    end_a_ground_point_id            INTEGER REFERENCES ground_points(id),
    end_a_component_instance_id      INTEGER REFERENCES component_instances(id),
    end_a_node_id                    INTEGER REFERENCES nodes(id),

    end_b_kind                       TEXT NOT NULL CHECK (end_b_kind IN ('cavity', 'splice', 'ground', 'component', 'loose')),
    end_b_cavity_assignment_id       INTEGER REFERENCES cavity_assignments(id),
    end_b_splice_id                  INTEGER REFERENCES splice_instances(id),
    end_b_ground_point_id            INTEGER REFERENCES ground_points(id),
    end_b_component_instance_id      INTEGER REFERENCES component_instances(id),
    end_b_node_id                    INTEGER REFERENCES nodes(id)
);

CREATE TABLE IF NOT EXISTS twist_groups (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    shielded    INTEGER NOT NULL DEFAULT 0 CHECK (shielded IN (0, 1)),
    drain       INTEGER NOT NULL DEFAULT 0 CHECK (drain IN (0, 1))
);

CREATE TABLE IF NOT EXISTS twist_group_wires (
    twist_group_id      INTEGER NOT NULL REFERENCES twist_groups(id) ON DELETE CASCADE,
    wire_instance_id     INTEGER NOT NULL REFERENCES wire_instances(id) ON DELETE CASCADE,
    PRIMARY KEY (twist_group_id, wire_instance_id)
);

-- Errores y avisos de Checks aceptados en este arnés (formato 10; Martin,
-- 2026-11-26: "se crimpa 18 AWG igual, probado"): se reconocen por su texto
-- exacto, así que si el texto cambia (otro valor, otro nombre) el aviso vuelve.
CREATE TABLE IF NOT EXISTS accepted_findings (
    message     TEXT PRIMARY KEY,
    note        TEXT NOT NULL DEFAULT ''
);

-- Revisiones congeladas (plan 4.2, Revision; formato 6): cada una es una copia
-- entera del proyecto tal como estaba, guardada como un archivo de proyecto
-- (SQLite) dentro de este, en el formato del programa que la congeló; al leerla
-- se pone al día en memoria, sin reescribirla. Guardar el proyecto no las toca.
CREATE TABLE IF NOT EXISTS revisions (
    id              INTEGER PRIMARY KEY,
    label           TEXT NOT NULL UNIQUE,
    frozen_at_ms    INTEGER NOT NULL,
    notes           TEXT NOT NULL DEFAULT '',
    snapshot        BLOB NOT NULL
);

-- Imágenes de los planos de autos que usa este archivo, como data URL, por una
-- clave que sale de su contenido (ver plan_images.rs). Aparte: pesan, y no
-- viajan con cada edición.
CREATE TABLE IF NOT EXISTS plan_images (
    id          TEXT PRIMARY KEY,
    data        TEXT NOT NULL
);
