import type { ReactNode } from "react";
import connectorsImg from "../../assets/manual/connectors.png";
import diagramImg from "../../assets/manual/diagram.png";
import goesToImg from "../../assets/manual/goesto.png";
import pinoutImg from "../../assets/manual/pinout.png";
import schematicImg from "../../assets/manual/schematic.png";

/**
 * El texto del manual. Al cambiar una pantalla, se actualiza su capítulo. Las
 * capturas (`assets/manual/`) son del arnés de ejemplo, con la ventana en su
 * tamaño inicial (1180 × 760).
 */

/** Las pestañas a las que lleva el manual. */
export type ManualTab = "Library" | "Topology" | "Diagram" | "Schematic" | "Connectors" | "Wires" | "Splices" | "Checks" | "Costs" | "Print" | "Revisions";

interface Chapter {
  id: string;
  title: string;
  tabs?: ManualTab[];
  body: ReactNode;
}

/** Algo que se ve en la pantalla (botón, campo, pestaña), con su nombre exacto. */
const U = ({ children }: { children: ReactNode }) => <b className="manual-ui">{children}</b>;

const Note = ({ children }: { children: ReactNode }) => <p className="manual-note">{children}</p>;

const Shot = ({ src, caption }: { src: string; caption: string }) => (
  <figure>
    <img src={src} alt={caption} width={1180} height={760} />
    <figcaption>{caption}</figcaption>
  </figure>
);

export const chapters: Chapter[] = [
  {
    id: "start",
    title: "Antes de empezar",
    body: (
      <>
        <p>
          Con este programa se diseña <strong>un arnés por archivo</strong>: se dibuja por dónde pasa, se carga a dónde va cada pin, y el programa calcula los
          largos de corte, los diámetros, el termocontraíble, la lista de materiales y las hojas para el taller.
        </p>
        <Shot src={diagramImg} caption="La ventana, con el arnés de ejemplo abierto en Diagram." />
        <ul>
          <li>
            <strong>Arriba, las pestañas.</strong> Son distintas vistas del mismo arnés: lo que se cambia en una cambia en todas.
          </li>
          <li>
            <strong>A la izquierda, el árbol</strong> (<U>Tree</U>): las ramas del arnés. El primer renglón es el arnés mismo; con un clic se editan sus datos.
          </li>
          <li>
            <strong>A la derecha, el Inspector:</strong> muestra y edita lo último que se tocó (un conector, un cable, un tramo…).
          </li>
          <li>
            <strong>Abajo:</strong> los errores y avisos, el nombre del arnés y la versión del programa.
          </li>
        </ul>
        <h3>Cuatro cosas que conviene saber</h3>
        <ol>
          <li>
            <strong>El arnés se guarda a mano</strong>, con el disquete de arriba a la derecha o con <kbd>Ctrl</kbd>+<kbd>S</kbd>. Un punto (•) al lado de su nombre, abajo, quiere decir que hay cambios
            sin guardar. La biblioteca de partes, en cambio, se guarda sola.
          </li>
          <li>
            <strong>Los cambios se deshacen</strong> con <kbd>Ctrl</kbd>+<kbd>Z</kbd>.
          </li>
          <li>
            <strong>Cada cable se carga una sola vez</strong>, desde cualquiera de sus dos puntas. En el conector de la otra punta aparece solo.
          </li>
          <li>
            <strong>Para practicar hay un arnés de ejemplo:</strong> <U>Topology</U> → <U>Load sample</U>. Se puede tocar todo: es una copia.
          </li>
        </ol>
      </>
    ),
  },
  {
    id: "first",
    title: "Un arnés nuevo, paso a paso",
    body: (
      <>
        <ol className="manual-steps">
          <li>
            <strong>Crear el archivo.</strong> En <U>Topology</U>, <U>New</U> y después <U>Save as…</U> para elegir dónde guardarlo. Con un clic en el nombre del
            arnés (arriba en el árbol) se cargan su nombre y su código en el Inspector.
          </li>
          <li>
            <strong>Ver que estén las partes.</strong> En <U>Library</U> se buscan los conectores y los cables que va a llevar. Lo que falte se carga ahí (capítulo
            3). Si todavía no se sabe qué conector va, se puede usar uno parecido y cambiarlo después.
          </li>
          <li>
            <strong>Dibujar por dónde pasa.</strong> En <U>Diagram</U>:
            <ul>
              <li>
                <U>+ Add the first node</U> pone el primer extremo. Conviene que sea el del conector principal (la ECU, el de motor).
              </li>
              <li>
                Al pasar el mouse por el extremo aparece un <U>+</U>. Se arrastra hasta un lugar vacío y queda dibujado un tramo con un extremo nuevo.
              </li>
              <li>
                Donde el arnés se abre en ramas va un breakout: clic en el largo del tramo y <U>+ breakout</U>. Del breakout se arrastran las demás ramas.
              </li>
            </ul>
          </li>
          <li>
            <strong>Poner los conectores.</strong> Doble clic en cada extremo: se elige la pieza (<U>Part</U>, escribiendo parte de su nombre), se le pone el nombre con que se lo reconoce en el
            taller ("Temp. agua", "Bobina 1") y <U>Assign connector</U>. La ventana pasa a mostrar su pinout: se puede cargar ahí mismo, o cerrarla con <U>Done</U> y
            dejarlo para después.
          </li>
          <li>
            <strong>Elegir el conector principal.</strong> Clic en el nombre del arnés, en el árbol, y en el Inspector <U>Main connector</U>. Desde él se miden las
            distancias y arranca la hoja de armado.
          </li>
          <li>
            <strong>Cargar los largos.</strong> Doble clic en el largo de cada tramo, se escribe en milímetros y <kbd>Enter</kbd>.{" "}
            <strong>Los tramos nuevos arrancan en 100 mm:</strong> hay que corregirlos todos, porque de ahí salen los largos de corte.
          </li>
          <li>
            <strong>Crear los splices y las masas</strong>, si lleva (capítulo 6). Conviene antes que los cables, para poder elegirlos como destino.
          </li>
          <li>
            <strong>Cargar el pinout.</strong> En <U>Connectors</U>, conector por conector: qué función tiene cada pin y a dónde va (capítulo 5). Empezando por el
            principal, los demás se van llenando solos.
          </li>
          <li>
            <strong>Revisar.</strong> En <U>Checks</U> está lo que falta o no cierra (capítulo 8).
          </li>
          <li>
            <strong>Imprimir.</strong> En <U>Print</U> están la lista de corte, los pinouts y la hoja de armado (capítulo 10).
          </li>
        </ol>
        <Note>Guardá seguido: Ctrl+S, en cualquier pestaña.</Note>
      </>
    ),
  },
  {
    id: "library",
    title: "La biblioteca de partes",
    tabs: ["Library"],
    body: (
      <>
        <p>
          Es el catálogo de lo que se compra: conectores, contactos, cables, termocontraíble… Sirve para todos los arneses y <strong>se guarda sola</strong>.
        </p>
        <Note>
          Es compartida: si se cambia una parte, cambia en todos los arneses que la usan. Para una pieza distinta, mejor cargar una nueva que modificar la que está.
        </Note>
        <h3>Nombre y número de parte</h3>
        <p>
          Cada parte tiene un <strong>nombre</strong> ("DT 2-way female") y un <strong>número de parte</strong> (DT06-2S). Se la busca y se la elige por el nombre;
          el número es para comprarla, y sale junto al nombre en las hojas y en la lista de materiales. Si una parte no tiene nombre, se muestra y se busca por
          su número.
        </p>
        <p>
          Donde se elige una parte, se escribe lo que se recuerde, en cualquier orden: <code>dt 2 female</code>, <code>coil</code>, <code>boot 63</code>. Si ningún
          nombre coincide, busca también por número. Un clic, sin escribir nada, muestra todas.
        </p>
        <h3>Cargar un conector</h3>
        <ol>
          <li>
            <U>Connectors</U> → <U>+ New connector</U>, un nombre (<U>Name</U>: "Tablero del cliente"), el número de parte si se sabe y{" "}
            <U>Add to library</U>. <strong>El nombre es con lo que después se lo busca</strong> para ponerlo en el arnés.
          </li>
          <li>
            Género (<U>Gender</U>: <U>Male</U> macho, <U>Female</U> hembra) y serie (<U>Series</U>: DT, DTM…). Para las series conocidas el programa dibuja la cara
            del conector.
          </li>
          <li>
            Las vías, en <U>Cavities</U>: cuántas son (<U>Ways</U>), cómo se numeran y la medida del contacto. Los pines van con el nombre
            del fabricante, y <strong>la mayúscula importa</strong>: "N" y "n" son dos pines distintos.
          </li>
          <li>
            El contacto (<U>Contact</U>) y el tapón (<U>Seal plug</U>) que lleva. No se cargan pin por pin: el programa pone el contacto en cada vía con cable y el
            tapón en las vacías. Si el cable va directo a la pieza (un ojal, una bornera), en <U>Contacts</U> va <U>None</U>.
          </li>
        </ol>
        <p>
          <strong>No hay que guardar:</strong> lo que se escribe queda guardado solo. Arriba, al lado del nombre del archivo, tiene que decir{" "}
          <U>✓ All changes saved</U>; si hubo un problema, lo dice ahí en rojo.
        </p>
        <p>
          <U>Missing data</U> filtra los conectores a los que les falta algún dato. El precio se puede dejar para después; sin precio, esa pieza no suma al costo.
        </p>
        <h3>Otras partes que se usan seguido</h3>
        <p>
          Cada tipo tiene su pestaña, con su botón azul arriba (<U>+ New wire</U>, <U>+ New contact</U>…) para cargar una nueva.
        </p>
        <table>
          <tbody>
            <tr><th>Wires</th><td>Los tipos de cable. El diámetro exterior (<U>OD</U>) hace falta para calcular el grueso del mazo y el termo.</td></tr>
            <tr><th>Devices</th><td>Equipos con pinout conocido (PDM, ECU). Se carga una vez y después se puede escribir "PDM30 OUT11" y el programa sabe qué pin es. Con <U>Paste pinout…</U> se pega la tabla desde Excel o PDF.</td></tr>
            <tr><th>Coverings</th><td>El termocontraíble.</td></tr>
            <tr><th>Boots</th><td>Los boots moldeados.</td></tr>
            <tr><th>Color code</th><td>Los tipos de señal (5V+, GND, 12V+…) y el color que el programa le sugiere a cada uno.</td></tr>
          </tbody>
        </table>
        <p>
          Las partes estándar (Deutsch DT/DTM/DTP, Superseal, cable M22759/32, termo Raychem…) <strong>llegan solas</strong>: si una actualización trae partes
          nuevas, al abrir el programa se suman y abajo aparece cuáles. Si no se quieren, <kbd>Ctrl</kbd>+<kbd>Z</kbd> en <U>Library</U>. Una parte estándar
          que se borró no vuelve sola; <U>Add standard parts</U> trae todas las que falten y completa datos vacíos de las que ya están.
        </p>
        <p>
          Al borrar una parte que usa el arnés abierto, el programa dice quién la usa y pregunta. Si se borra igual, el arnés queda sin sus datos: se deshace
          con <kbd>Ctrl</kbd>+<kbd>Z</kbd>.
        </p>
      </>
    ),
  },
  {
    id: "diagram",
    title: "El recorrido y las medidas",
    tabs: ["Diagram", "Topology"],
    body: (
      <>
        <p>
          El arnés se arma con <strong>nodos</strong> (los extremos con conector, los breakouts, las masas) unidos por <strong>tramos</strong> con su largo. Lo más
          cómodo es dibujarlo en <U>Diagram</U>; <U>Topology</U> muestra lo mismo en tablas. El dibujo se acomoda a gusto y no está a escala: lo que vale es el largo
          escrito. Con <U>To scale</U>, cada tramo se dibuja con su largo real: una rama nueva toma el largo con el que se la dibujó (después se corrige), y al
          arrastrar un nodo, llega hasta donde ese largo alcanza. La escala no cambia sola: si algún tramo queda muy chico, aparece <U>Adjust the scale</U>.
        </p>
        <p>
          Cada breakout lleva un número, el mismo en el dibujo, el árbol, las tablas y las hojas impresas. Se numeran desde el conector principal, así que al
          agregar o sacar ramas pueden cambiar: conviene imprimir juntas las hojas que se llevan a la mesa.
        </p>
        <table>
          <thead><tr><th>Un tramo…</th><th>Quiere decir</th></tr></thead>
          <tbody>
            <tr><td>Negro</td><td>Tiene un termo asignado (un solo cable negro se le parece, pero es más fino y sin brillo)</td></tr>
            <tr><td>Con los cables a la vista</td><td>Todavía no tiene termo. Se ven los cables que pasan, en sus colores</td></tr>
            <tr><td>Punteado</td><td>Todavía no pasa ningún cable</td></tr>
          </tbody>
        </table>
        <p>
          El grueso dibujado sale del diámetro calculado, y en las puntas se ve lo que lleva cada una: boot, molde o termo con adhesivo. Cada conector se ve
          como apoyado en la mesa, con la traba arriba: la forma es la de su familia, para reconocerlo. Uno en gris claro es una familia que el programa no sabe
          dibujar; si es solo un contorno punteado, a ese extremo todavía le falta asignarle el conector. <U>pending</U>, al lado del ID, es que el conector
          todavía no está marcado como terminado.
        </p>
        <table>
          <thead><tr><th>Para…</th><th>En Diagram</th></tr></thead>
          <tbody>
            <tr><td>Agregar una rama</td><td>Arrastrar el <U>+</U> de un nodo a un lugar vacío</td></tr>
            <tr><td>Unir dos nodos</td><td>Arrastrar el <U>+</U> de uno hasta el otro (no se puede cerrar un lazo)</td></tr>
            <tr><td>Abrir un breakout en un tramo</td><td>Clic en el largo del tramo → <U>+ breakout</U>. Parte el largo en dos mitades: hay que corregirlas</td></tr>
            <tr><td>Cambiar un largo</td><td>Doble clic en el largo, escribirlo y <kbd>Enter</kbd></td></tr>
            <tr><td>Poner un conector, o cargar su pinout</td><td>Doble clic en el extremo. Se cierra con <U>Done</U>, la × o un clic afuera</td></tr>
            <tr><td>Mover</td><td>Arrastrar el nodo. <U>Auto layout</U> acomoda todo solo</td></tr>
            <tr><td>Borrar un tramo o un nodo</td><td>Clic y <kbd>Supr</kbd>. Los conectores se borran en <U>Connectors</U>; los splices y masas, en <U>Splices</U></td></tr>
            <tr><td>Ver por dónde pasa un cable</td><td>Elegirlo en otra pestaña (<U>Wires</U>, por ejemplo) y volver: queda resaltado</td></tr>
          </tbody>
        </table>
        <p>
          <U>Distance from…</U> muestra a cuánto está cada punto del conector principal, para marcar la mesa desde un solo lugar.
        </p>
        <h3>Termo, boots y moldes</h3>
        <ul>
          <li>
            <strong>De un tramo:</strong> clic en el tramo. El Inspector muestra el diámetro del mazo y el termo que sugiere (<U>Suggested heat-shrink</U>). Si{" "}
            <U>Covering</U> queda vacío, las hojas usan el sugerido.
          </li>
          <li>
            <strong>De un conector:</strong> <U>Termination</U>: boot recto, boot a 90°, termo con adhesivo o nada.
          </li>
          <li>
            <strong>De un breakout:</strong> <U>Termination</U>: molde en T, termo con adhesivo, boot recto o nada.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "connectors",
    title: "El pinout de cada conector",
    tabs: ["Connectors", "Wires"],
    body: (
      <>
        <p>
          Acá se carga casi todo. A la izquierda se elige el conector; a la derecha está su pinout, <strong>con una fila por pin</strong>. Al escribir en un pin
          vacío se crea el cable. Es el mismo pinout que aparece con doble clic en el conector, en <U>Diagram</U>.
        </p>
        <Shot src={connectorsImg} caption="Connectors. Con los dos botones de arriba a la derecha se muestran u ocultan el árbol y el Inspector, para tener más lugar." />
        <p>
          <U>+ New connector</U> pide primero la pieza y el nombre. En la lista, el número es cuántos pines tienen cable.
        </p>
        <table>
          <tbody>
            <tr><th>Function</th><td>Qué es: "5V", "Temp. agua", "12V+ Bobina 1".</td></tr>
            <tr><th>Category</th><td>El tipo de señal. Le pone al cable el color sugerido, si no tiene uno elegido a mano.</td></tr>
            <tr><th>Goes to</th><td>A dónde va (ver abajo). Si es un splice, debajo aparece dónde termina de verdad.</td></tr>
            <tr><th>Wire</th><td>El tipo de cable. El programa propone uno que entre en el contacto.</td></tr>
            <tr><th>Color</th><td>El color del cable: se elige de la lista o se escribe, en inglés (<code>red</code>, <code>blue</code>) para que el programa lo dibuje; de dos colores, <code>red/white</code>.</td></tr>
            <tr><th>Length</th><td>El largo de corte en mm, calculado; <U>by hand</U> si se puso a mano. Una raya quiere decir que todavía no se puede calcular.</td></tr>
          </tbody>
        </table>
        <h3>Cómo se escribe el destino (Goes to)</h3>
        <p>
          Con el campo vacío, un clic muestra a dónde se puede ir: primero los pines que esperan un cable con la misma función, y después los conectores (al
          elegir uno se ven sus pines), los splices y las masas. Al escribir quedan los que coinciden, por su nombre o <strong>por lo que hacen</strong>:{" "}
          <code>damper</code> encuentra los pines de ese cable. Se elige con un clic, o con las flechas y <kbd>Enter</kbd>.
        </p>
        <Shot src={goesToImg} caption="Al lado de cada pin dice qué función cumple y a dónde va, o si está libre." />
        <table>
          <tbody>
            <tr><th>Un pin</th><td>Nombre del conector, dos puntos y el pin: <code>MAP:2</code>, <code>Motor:EE</code>. También con su código: <code>X2:2</code></td></tr>
            <tr><th>Un splice</th><td>Su nombre o su código: <code>SP: 5V sensores</code>, <code>SP1</code></td></tr>
            <tr><th>Una masa</th><td>Su nombre o su código: <code>Masa motor</code>, <code>G1</code></td></tr>
            <tr><th>Un pin de un equipo</th><td><code>PDM30 OUT11</code> (si ese equipo está puesto en el arnés)</td></tr>
          </tbody>
        </table>
        <p>
          Si el pin de destino ya tiene un cable que todavía no va a ningún lado (se cargó su función desde el otro conector), se usa ese cable, con su
          función, categoría y color: no queda un cable de cada lado. Si ese cable ya va a otro lado, se agrega un segundo cable al pin. Queda el tipo de
          cable del destino: si el de este pin era otro, lo avisa arriba. Lo mismo pasa al pegar un pinout (ahí gana lo que trae la tabla) y en el
          Inspector, en <U>From</U> y <U>To</U>.
        </p>
        <h3>Para cargar más rápido</h3>
        <ul>
          <li>
            <U>Paste pinout…</U> pega la tabla del cliente desde Excel o PDF. Antes de aplicar muestra qué va a hacer con cada fila.
          </li>
          <li>
            <U>↓ next</U> copia esa fila al próximo pin libre, para cables casi iguales.
          </li>
          <li>
            <kbd>Enter</kbd> pasa a la misma columna de la fila de abajo, como en una planilla.
          </li>
          <li>
            <U>Duplicate</U> copia el conector entero con su pinout (bobinas, inyectores). Los cables que iban al pin de otro conector quedan sin destino, para
            completarlos, y al conector nuevo hay que ubicarlo en el recorrido (<U>Placed at</U>).
          </li>
          <li>
            <U>+ wire</U> agrega otro cable al mismo pin.
          </li>
        </ul>
        <p>
          Cuando el conector está terminado, <U>Status</U> pasa de <U>Pending</U> a <U>Complete</U>.
        </p>
        <h3>Si un texto no entra en su columna</h3>
        <p>
          En todas las tablas, el borde del título de cada columna se arrastra para ensancharla; con doble clic queda del ancho de su contenido. Al pasar el
          mouse por algo cortado se lee entero. Los anchos se recuerdan en esa computadora, y la flechita del final del título los vuelve a los originales. El
          árbol, el Inspector y la lista de conectores también se ensanchan desde su borde.
        </p>
        <h3>Casos especiales</h3>
        <ul>
          <li>
            <strong>Conector que enchufa con otro arnés:</strong> marcar <U>Interconnect</U> y escribir con qué enchufa (por ejemplo "Adquisición · ADQ. Chassis"):
            se ve con "⇄" debajo del conector en el diagrama, la hoja de armado y el pinout. Aparece además una columna para anotar qué hay del otro lado de cada pin.
          </li>
          <li>
            <strong>Conector que no va en esta versión del arnés</strong> (el chasis sin wastegate): marcar <U>Not in this version</U>. Queda
            cargado, pero ni él ni lo que solo existe por él (sus cables, los splices que lo alimentan, su rama) salen en el diagrama, el esquema ni las hojas,
            ni se cortan ni se compran. Un splice que se queda con un solo cable se va con ese cable. Si queda un splice que todavía une varios cables pero ya no
            alimenta nada (en la wastegate, el de las tres salidas del PDM), se oculta también: en <U>Splices</U> (o en el Inspector) marcar <U>Hidden</U>, y esas
            vías del PDM quedan en n/c. En la lista dice <U>hidden</U>. Para volver a usarlo, se desmarca.
          </li>
          <li>
            <strong>Cable que llega hasta un lugar y queda suelto:</strong> en <U>Goes to</U>, escribir <code>loose</code> y elegir el lugar.
          </li>
          <li>
            <strong>Poner un largo a mano:</strong> clic en el cable y, en el Inspector, <U>Cut length by hand</U>. Se corta tal cual: no se le suma margen.
          </li>
          <li>
            <strong>Cable comprado de varios conductores</strong> (par trenzado, termocupla): clic en cada conductor y, en el Inspector, <U>Bought cable</U>. Se corta
            y se compra una sola vez.
          </li>
        </ul>
        <p>
          <U>Wires</U> es la lista de todos los cables, para revisar o cambiar varios seguidos.
        </p>
      </>
    ),
  },
  {
    id: "splices",
    title: "Splices y masas",
    tabs: ["Splices", "Diagram"],
    body: (
      <>
        <h3>Un splice</h3>
        <ol>
          <li>
            <U>Splices</U> → <U>+ New splice</U>, y ponerle un nombre que diga qué une ("5V sensores").
          </li>
          <li>
            <strong>Ubicarlo</strong> en su misma fila, con <U>Location</U>: en un conector o breakout, o sobre un tramo. Se busca escribiendo el nombre
            ("Lambda"). En un tramo, <U>Distance</U> es a cuántos milímetros está, y <U>Measured from</U>, desde qué punta.
          </li>
          <li>
            En <U>Connectors</U>, ponerlo como destino de cada cable que le llega.
          </li>
        </ol>
        <Note>
          Un splice nuevo aparece en un nodo cualquiera: hay que ubicarlo. Si queda en el mismo nodo que un conector, el cable entre los dos sale con 0 mm de corte.
          Si va unos centímetros detrás del conector, elegí el tramo que llega a él, con la distancia real.
        </Note>
        <h3>Una masa</h3>
        <ol>
          <li>
            En <U>Diagram</U>, dibujar el extremo donde va atornillada y, con un clic en él, cambiar <U>Kind</U> a <U>Ground point</U> en el Inspector.
          </li>
          <li>
            <U>+ Create the ground point here</U>: ahí se ponen el nombre y el ojal.
          </li>
          <li>
            En <U>Connectors</U>, ponerla como destino de los cables que van a masa.
          </li>
        </ol>
        <p>
          Las resistencias y los diodos (<U>Components</U>) se cargan igual que un splice. El tipo tiene que estar antes en <U>Library</U>.
        </p>
      </>
    ),
  },
  {
    id: "schematic",
    title: "El esquema pin a pin",
    tabs: ["Schematic"],
    body: (
      <>
        <p>Se arma solo con lo cargado en los pinouts. Sirve para seguir un circuito y para revisarlo con el téster.</p>
        <Shot src={schematicImg} caption="Con un cable elegido queda resaltado todo su circuito." />
        <ul>
          <li>
            <strong>Ver solo algunos cables:</strong> escribir arriba ("5V", "W012", "red"), tocar un tipo de señal, o un color de la lista de abajo a la derecha.
          </li>
          <li>
            <strong>Seguir un circuito:</strong> clic en un cable. Con un clic en un conector se resaltan todos los suyos.
          </li>
          <li>
            <strong>Agregar un cable:</strong> arrastrar de un pin a otro.
          </li>
          <li>
            <strong>Acomodar:</strong> arrastrar los bloques; quedan donde se los deja. <U>Re-arrange</U> los vuelve a acomodar solo.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "checks",
    title: "Errores y avisos",
    tabs: ["Checks"],
    body: (
      <>
        <p>
          El programa revisa el arnés todo el tiempo. Los <strong>errores</strong> hay que resolverlos; los <strong>avisos</strong> hay que mirarlos, y pueden estar
          bien. Con un clic en uno se ve en el Inspector el elemento del que habla.
        </p>
        <table>
          <thead><tr><th>Si dice…</th><th>Quiere decir</th></tr></thead>
          <tbody>
            <tr><td><U>Parts not in the library</U></td><td>El arnés usa partes que la biblioteca abierta no tiene: se borraron, o es otra biblioteca. Sus medidas y costos no están.</td></tr>
            <tr><td><U>Pending connectors</U></td><td>Ese conector sigue marcado como pendiente. Al terminarlo, <U>Status</U> en <U>Complete</U>.</td></tr>
            <tr><td><U>Wire gauge vs contact</U></td><td>El cable es muy grueso o muy fino para el contacto.</td></tr>
            <tr><td><U>Wired cavities without contact</U></td><td>Al conector le falta el contacto en la biblioteca.</td></tr>
            <tr><td><U>Unused cavities without seal plug</U></td><td>Al conector le falta el tapón en la biblioteca.</td></tr>
            <tr><td><U>Zero cut length</U></td><td>Un cable sale con 0 mm: casi siempre, un splice ubicado en el mismo nodo que el conector.</td></tr>
            <tr><td><U>Heat-shrink fit</U></td><td>Ningún termo de la biblioteca sirve para ese diámetro, o el elegido no calza.</td></tr>
            <tr><td><U>Same net, different names</U></td><td>Cables unidos entre sí con nombres distintos. Puede ser un error de carga o estar bien.</td></tr>
            <tr><td><U>Missing signal type</U></td><td>Cables sin tipo de señal. Con <U>Set all</U> se aplican todos los sugeridos.</td></tr>
            <tr><td><U>Main connector</U></td><td>Falta elegir el conector principal.</td></tr>
          </tbody>
        </table>
        <p>
          Si algo está bien así en este arnés, <U>Accept</U> lo saca de la cuenta, con una nota de por qué. Queda abajo, en <U>Accepted</U>, y se puede volver atrás
          con <U>Restore</U>.
        </p>
      </>
    ),
  },
  {
    id: "electrical",
    title: "Corriente y caída de tensión",
    tabs: ["Wires"],
    body: (
      <>
        <p>
          Es opcional. Sirve para saber si un cable o un contacto quedan chicos para la corriente que llevan, y cuánta tensión se pierde en el camino. Se carga en el
          Inspector, con el cable elegido (los dos primeros, también en <U>Wires</U>):
        </p>
        <ol>
          <li>
            <U>Load</U>: los amperes que consume lo que alimenta ese cable.
          </li>
          <li>
            <U>Protection</U>: los amperes del fusible o de la salida del PDM que lo protege. Alcanza con cargarla en un cable del circuito.
          </li>
          <li>
            <U>Source</U>: solo si hay splices. Se marca el pin por donde entra la corriente al arnés (la salida del PDM, el pin de 12V del conector de motor). Con
            eso, el programa suma solo lo que pasa por el cable que alimenta el splice.
          </li>
        </ol>
        <p>
          Los números en gris los calculó el programa; si se escribe uno, vale el escrito. El Inspector muestra cuánto aguanta el cable ahí donde pasa (cuenta los
          demás cables del mazo y la temperatura) y la caída de tensión.
        </p>
        <p>
          La caída máxima y la temperatura del arnés están en sus datos (clic en su nombre, en el árbol). La caída se calcula con el cable a 20 °C: con el cable a
          70 °C es un 20 % mayor.
        </p>
      </>
    ),
  },
  {
    id: "print",
    title: "Hojas para el taller y costos",
    tabs: ["Print", "Costs"],
    body: (
      <>
        <p>
          En <U>Print</U> se elige la hoja a la izquierda y a la derecha se ve como va a salir. <U>Print / Save as PDF…</U> la imprime; para un PDF, se elige
          "Guardar como PDF" en lugar de la impresora.
        </p>
        <Shot src={pinoutImg} caption="La hoja de pinout, con el formato de las planillas del taller." />
        <table>
          <tbody>
            <tr><th>Cut list</th><td>Lista de corte: cada cable con su largo, los metros de cada tipo, los termos y los boots. Con <U>Hide names</U> los cables iguales van juntos con la cantidad; <U>Round cut lengths</U> redondea para arriba.</td></tr>
            <tr><th>Pinout sheets</th><td>El pinout de cada conector, con su vista. Los conectores que no interesan se destildan. Para no dejar lugar en blanco, el orden puede cambiar un poco: si uno no entra al final de la hoja, pasa antes otro que sí.</td></tr>
            <tr><th>Assembly drawing</th><td>Hoja de armado para la mesa: una vista general y un dibujo por breakout (los que entren en cada hoja), todo en un solo dibujo, o el diagrama tal cual se ve en la pestaña Diagram (<U>As in the Diagram tab</U>).</td></tr>
            <tr><th>Schematic</th><td>El esquema, entero o solo una función (los 12V+, las masas), para revisar con el téster.</td></tr>
            <tr><th>Label list</th><td>Las etiquetas; se pueden exportar para la impresora (<U>Export CSV…</U>).</td></tr>
          </tbody>
        </table>
        <p>
          <U>Costs</U> tiene, cada uno en su pestaña, los materiales con el costo en dólares, los largos de corte, los termos, los boots y moldes, y el calibre de
          salida de cada splice. Las horas, el valor de la hora y la ganancia (<U>Markup</U>) se cargan en los datos del
          arnés (clic en su nombre, en el árbol).
        </p>
      </>
    ),
  },
  {
    id: "files",
    title: "Archivos, copias y revisiones",
    tabs: ["Topology", "Revisions"],
    body: (
      <>
        <ul>
          <li>
            <strong>El arnés</strong> es un archivo <code>.db</code>, donde se lo haya guardado. Cada vez que se guarda, lo anterior queda al lado con{" "}
            <code>.bak</code> al final.
          </li>
          <li>
            <strong>Al abrir el programa se abre solo el último arnés</strong> que se usó, también después de actualizar. Los anteriores están en{" "}
            <U>Recent…</U>, al lado del botón de la carpeta en <U>Topology</U>, y en la pantalla sin proyecto. Si el archivo se movió, avisa abajo: se abre
            desde su lugar nuevo con la carpeta.
          </li>
          <li>
            <strong>La biblioteca</strong> está en <code>Documentos\Harness Designer\library.db</code>, salvo que se haya abierto otra. Conviene hacerle una copia de
            vez en cuando.
          </li>
          <li>
            <strong>Si el programa se cierra de golpe</strong>, al volver a abrirlo ofrece recuperar lo que no se había guardado (<U>Recover</U>).
          </li>
          <li>
            <strong>Si otra computadora cambió el mismo archivo</strong> mientras estaba abierto (una carpeta compartida o sincronizada), al guardar el programa avisa y
            pregunta antes de pisarlo. Para quedarse con las dos versiones: <U>Cancel</U> y <U>Save as…</U>
          </li>
        </ul>
        <h3>Llevar un arnés a otra computadora</h3>
        <Note>
          El archivo del arnés no lleva las partes adentro: las busca en la biblioteca. Con otra biblioteca puede mostrar piezas equivocadas: <U>Checks</U> avisa solo las
          que faltan. Hay que llevar los dos archivos: el del arnés y library.db.
        </Note>
        <p>
          En la otra computadora, la biblioteca que se llevó se abre con el botón de la carpeta, en <U>Library</U>. No hay que copiarla encima de la que ya estaba:
          se perdería. Las dos computadoras tienen que tener la misma versión del programa.
        </p>
        <h3>Revisiones</h3>
        <p>
          Antes de un cambio grande, o al entregar el arnés, <U>Freeze</U> (en <U>Revisions</U>) guarda una copia de cómo está (A, B, C…) dentro del mismo archivo.
          Con <U>Compare with now</U> se ve todo lo que cambió desde entonces.
        </p>
      </>
    ),
  },
  {
    id: "faq",
    title: "Problemas comunes",
    body: (
      <dl>
        <dt>No encuentro el conector en la lista.</dt>
        <dd>
          Falta en la biblioteca: se carga en <U>Library</U> → <U>Connectors</U> → <U>+ New connector</U>. Si ya se cargó, está con el nombre que se le puso o,
          si quedó sin nombre, con su número de parte; el buscador de <U>Library</U> también mira la descripción.
        </dd>
        <dt>Cargué las vías en la biblioteca y el conector del arnés no las tiene.</dt>
        <dd>
          Se puso en el arnés antes de cargarlas. En su pinout aparece un aviso: <U>Update the pins</U> lo pone al día, sin perder los cables.
        </dd>
        <dt>Escribo el destino y dice que "isn't a pin, splice, ground or component".</dt>
        <dd>
          Ese conector, splice o masa todavía no existe en el arnés, o el pin está mal escrito: la mayúscula importa. Si hay dos con el mismo nombre, hay que elegirlo
          de la lista.
        </dd>
        <dt>El largo de un cable sale con una raya.</dt>
        <dd>
          Le falta una punta, o uno de sus conectores no está unido al resto del arnés. En <U>Diagram</U> se ve cuál quedó suelto.
        </dd>
        <dt>El largo de un cable está mal.</dt>
        <dd>Algún tramo tiene mal el largo. Con un clic en el cable, el Inspector muestra por qué tramos pasa y cuánto suma cada uno.</dd>
        <dt>No puedo borrar un nodo o un tramo.</dt>
        <dd>Tiene un conector, una masa o un splice: primero se borra o se cambia de lugar eso.</dd>
        <dt>No veo el árbol o el Inspector.</dt>
        <dd>
          Se muestran y se ocultan con los dos botones de arriba a la derecha. En <U>Library</U>, <U>Print</U>, <U>Revisions</U> y <U>Manual</U> no aparecen.
        </dd>
        <dt>Dice que el archivo es de una versión más nueva.</dt>
        <dd>Se guardó con un programa más nuevo: hay que actualizar este, con un clic en la versión, abajo a la derecha.</dd>
      </dl>
    ),
  },
  {
    id: "keys",
    title: "Atajos",
    body: (
      <table>
        <tbody>
          <tr><th><kbd>Ctrl</kbd>+<kbd>S</kbd></th><td>Guardar el arnés, desde cualquier pestaña</td></tr>
          <tr><th><kbd>Ctrl</kbd>+<kbd>Z</kbd></th><td>Deshacer (en <U>Library</U>, lo de la biblioteca; en las demás pestañas, lo del arnés; en un campo a medio escribir o un buscador, lo escrito)</td></tr>
          <tr><th><kbd>Ctrl</kbd>+<kbd>Y</kbd></th><td>Rehacer (también <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>)</td></tr>
          <tr><th><kbd>Enter</kbd></th><td>Confirmar lo escrito</td></tr>
          <tr><th><kbd>Esc</kbd></th><td>Volver a lo que estaba, en un destino o un largo</td></tr>
          <tr><th><kbd>Supr</kbd></th><td>Borrar el tramo o el nodo elegido, en <U>Diagram</U></td></tr>
          <tr><th>Rueda del mouse</th><td>Acercar y alejar, en <U>Diagram</U> y <U>Schematic</U></td></tr>
          <tr><th><kbd>Ctrl</kbd>+<kbd>F</kbd></th><td>Buscar una palabra en este manual</td></tr>
        </tbody>
      </table>
    ),
  },
];
