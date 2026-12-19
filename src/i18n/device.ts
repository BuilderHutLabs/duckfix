import { de } from './de';
import { en } from './en';
import { es } from './es';
import { pl, type Strings } from './pl';
import type { Lang } from './index';

/** What the app runs on, as far as the texts care. */
export interface Device {
  /** Not a phone: a tablet or a computer. */
  big: boolean;
  /** Worked with a mouse, not a finger. */
  mouse: boolean;
}

/** The shorter side of the screen from which it is a tablet (CSS px). */
const TABLET_SIDE = 600;

export function detectDevice(): Device {
  const mouse = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  const side = typeof screen === 'undefined' ? 0 : Math.min(screen.width, screen.height);
  return { big: mouse || side >= TABLET_SIDE, mouse };
}

type Texts = Partial<Strings>;

/**
 * The dictionaries speak of a phone and a finger. `big`: the texts that name the phone, for a tablet
 * or a computer; `mouse`: the ones that name the finger or a tap, for a mouse.
 */
export const DEVICE_TEXTS: Record<Lang, { big: Texts; mouse: Texts }> = {
  pl: {
    big: {
      homeTagline: 'Skaner i edytor PDF',
      privacyNote: 'Dokumenty są obrabiane na Twoim urządzeniu.',
      welcomeLead: 'Twój skaner i edytor PDF.',
      welcomePoints: ['Zrób zdjęcie kartki albo otwórz plik.', 'Wyprostuję i obrócę strony sam.', 'Wszystko zostaje na Twoim urządzeniu.'],
      docTextReadingHint: 'Tekst skanów rozpoznaję na tym urządzeniu, więc przy wielu stronach to chwilę potrwa.',
      docRemove: 'Usuń z urządzenia',
      docRemoveConfirm: (name) => `Usunąć „${name}” z urządzenia? Tego nie da się cofnąć.`,
      cameraFailed: 'Nie udało się włączyć aparatu w aplikacji. Możesz zrobić zdjęcie aparatem urządzenia.',
      cameraPhone: 'Aparat urządzenia',
      stampOwnRemoveConfirm: 'Usunąć tę pieczątkę z urządzenia?',
      signatureRemove: 'Usuń z urządzenia',
      signatureRemoveConfirm: 'Usunąć ten podpis z urządzenia?',
      signatureLocal: 'Twój podpis jest zapisany tylko na tym urządzeniu.',
      stampLocal: 'Twoje pieczątki są zapisane tylko na tym urządzeniu.',
      tipSign: 'Podpisz: narysuj podpis raz, a będzie pod ręką w każdym dokumencie. Zostaje tylko na tym urządzeniu.',
      insertFiles: 'Pliki z urządzenia',
      backupPartial: (what) => `Nie udało się przywrócić: ${what}. Zwolnij miejsce na urządzeniu i wczytaj kopię jeszcze raz.`,
    },
    mouse: {
      coverHint: 'Przeciągnij myszą po stronie, żeby zasłonić fragment. Czarny ukrywa dane na stałe.',
      penHint: 'Rysuj myszą po stronie.',
      highlightHint: 'Przeciągnij myszą po tekście, żeby go zaznaczyć.',
      textMarkHint: 'Przeciągnij myszą po słowach na stronie.',
      shapeHint: 'Przeciągnij myszą od rogu do rogu.',
      eraserHint: 'Przeciągnij myszą po rysunku, żeby go zmazać.',
      signatureDrawHint: 'Podpisz się myszą w ramce.',
      signatureHelpImage:
        'Podpis narysowany myszą albo zrobiony ze zdjęcia to obrazek na dokumencie, tak jak podpis na zeskanowanej kartce. Nie jest to podpis elektroniczny (kwalifikowany, zaufany ani osobisty).',
      fixManualHint: 'Przeciągnij myszą po starym napisie, a potem wpisz nowy.',
      tipZoom: 'Przybliż stronę: Ctrl + kółko myszy albo podwójne kliknięcie.',
      tipStraighten: 'Przesuń miarkę myszą, aż tekst będzie równy z kratką. „0°” wraca do początku, „Auto” prostuje samo.',
      straightenHint: 'Przesuń miarkę myszą, aż linie tekstu ułożą się równo z kratką.',
      splitTip: 'Kliknij nożyczki między stronami, żeby ciąć albo cofnąć cięcie.',
      docsSortTurn: 'Kliknij jeszcze raz, żeby odwrócić kolejność',
      footerTapHint: 'Kliknij miejsce na stronie, żeby coś tam dodać',
      openInSafariHint: 'Kliknij ⋯ w rogu ekranu i wybierz „Otwórz w Safari”.',
      rotateHint: 'Kliknij stronę, by ją obrócić',
      wordStrikeHint: 'Kliknij słowo, które jest niepotrzebne. Przekreślę je.',
      wordCircleHint: 'Kliknij odpowiedź, którą chcesz zakreślić.',
      writeHint: 'Kliknij miejsce albo kropki na stronie: tekst sam stanie na linii. Kliknij tekst dwa razy, żeby go zmienić.',
      tickHint: 'Kliknij kratkę albo miejsce na stronie.',
      dateHint: 'Kliknij miejsce na stronie, gdzie ma być dzisiejsza data.',
      numHint: (n) => `Kliknij miejsce. Następny numerek: ${n}`,
      shotsHint: 'Kliknij ✕ przy nieudanym zdjęciu. Reszta pójdzie dalej po „Gotowe”.',
      tipFixText: 'Kliknij słowo, które chcesz zmienić. Nowe wpiszę w tym samym kolorze i wielkości, na tle kartki.',
      fixTextHint: 'Kliknij słowo, które chcesz zmienić. Dopasuję kolor, wielkość i tło do oryginału.',
      fixPickHint: 'Kliknij stronę, na której chcesz poprawić tekst.',
      tipEditor:
        'Kliknij stronę, żeby ją obejrzeć i edytować. Kliknij prawym przyciskiem, a pokaże się menu: Obróć, Duplikuj, Filtr, Usuń. Przytrzymaj i przesuń, żeby zmienić kolejność.',
      tipCheck: (n, reasons) => pl.tipCheck(n, reasons).replace('Dotknij', 'Kliknij'),
      detectBlankHint: 'Oznaczę puste kartki, żeby dało się je usunąć jednym kliknięciem.',
      backupReady: (n, size) => pl.backupReady(n, size).replace('Dotknij', 'Kliknij'),
    },
  },
  en: {
    big: {
      homeTagline: 'PDF scanner and editor',
      privacyNote: 'Documents are processed on your device.',
      welcomeLead: 'Your PDF scanner and editor.',
      welcomePoints: [
        'Take a photo of a page or open a file.',
        'I straighten and turn the pages myself.',
        'Everything stays on your device.',
      ],
      docTextReadingHint: 'Scans are read on this device, so many pages take a moment.',
      docRemove: 'Remove from the device',
      docRemoveConfirm: (name) => `Remove “${name}” from the device? This cannot be undone.`,
      cameraFailed: "The camera could not start inside the app. You can take the photo with your device's camera.",
      cameraPhone: 'Device camera',
      stampOwnRemoveConfirm: 'Remove this stamp from the device?',
      signatureRemove: 'Remove from the device',
      signatureRemoveConfirm: 'Remove this signature from the device?',
      signatureLocal: 'Your signature is kept only on this device.',
      stampLocal: 'Your stamps are kept only on this device.',
      tipSign: 'Sign: draw your signature once and it is at hand in every document. It stays on this device only.',
      insertFiles: 'Files from the device',
      backupPartial: (what) => `Could not restore: ${what}. Free up space on the device and load the backup again.`,
    },
    mouse: {
      coverHint: 'Drag the mouse over the page to cover a part. Black hides data for good.',
      penHint: 'Draw on the page with the mouse.',
      highlightHint: 'Drag the mouse over the text to highlight it.',
      textMarkHint: 'Drag the mouse over the words on the page.',
      shapeHint: 'Drag the mouse from corner to corner.',
      eraserHint: 'Drag the mouse over a drawing to rub it out.',
      signatureDrawHint: 'Sign with the mouse in the box.',
      signatureHelpImage:
        'A signature drawn with a mouse or taken from a photo is a picture on the document, like a signature on a scanned page. It is not an electronic signature (qualified, trusted profile or e-ID).',
      fixManualHint: 'Drag the mouse over the old words, then type the new ones.',
      tipZoom: 'Zoom in: Ctrl + the mouse wheel or a double click.',
      tipStraighten:
        'Move the scale with the mouse until the text runs level with the grid. “0°” goes back to the start, “Auto” straightens it for you.',
      straightenHint: 'Move the scale with the mouse until the lines of text run level with the grid.',
      splitTip: 'Click the scissors between pages to cut there or undo the cut.',
      docsSortTurn: 'Click again to reverse the order',
      footerTapHint: 'Click a place on the page to add something there',
      openInSafariHint: 'Click ⋯ in the corner of the screen and choose “Open in Safari”.',
      rotateHint: 'Click a page to rotate it',
      wordStrikeHint: 'Click the word that does not apply. I will cross it out.',
      wordCircleHint: 'Click the answer you want to circle.',
      writeHint: 'Click the page or its dotted line: the text sits on the line by itself. Click a text twice to change it.',
      tickHint: 'Click a box or a place on the page.',
      dateHint: "Click the page where today's date should go.",
      numHint: (n) => `Click a spot. Next number: ${n}`,
      shotsHint: 'Click ✕ on a bad photo. The rest go on with “Done”.',
      tipFixText: 'Click the word you want to change. I write the new one in the same colour and size, on the colour of the paper.',
      fixTextHint: 'Click the word you want to change. I match the colour, size and background to the original.',
      fixPickHint: 'Click the page with the text you want to fix.',
      tipEditor:
        'Click a page to see and edit it. Right-click it for its menu: Rotate, Duplicate, Filter, Delete. Hold and move it to change the order.',
      tipCheck: (n, reasons) => en.tipCheck(n, reasons).replace('Tap', 'Click'),
      detectBlankHint: 'Blank sheets are marked so you can remove them with one click.',
      backupReady: (n, size) => en.backupReady(n, size).replace('Tap', 'Click'),
    },
  },
  de: {
    big: {
      homeTagline: 'PDF-Scanner und -Editor',
      privacyNote: 'Dokumente werden auf deinem Gerät bearbeitet.',
      welcomeLead: 'Dein PDF-Scanner und -Editor.',
      welcomePoints: [
        'Fotografiere ein Blatt oder öffne eine Datei.',
        'Ich richte die Seiten selbst gerade und drehe sie.',
        'Alles bleibt auf deinem Gerät.',
      ],
      docTextReadingHint: 'Scans werden auf diesem Gerät gelesen, bei vielen Seiten dauert es einen Moment.',
      docRemove: 'Vom Gerät löschen',
      docRemoveConfirm: (name) => `„${name}“ vom Gerät löschen? Das lässt sich nicht rückgängig machen.`,
      cameraFailed: 'Die Kamera konnte in der App nicht starten. Du kannst das Foto mit der Kamera des Geräts machen.',
      cameraPhone: 'Gerätekamera',
      stampOwnRemoveConfirm: 'Diesen Stempel vom Gerät löschen?',
      signatureRemove: 'Vom Gerät löschen',
      signatureRemoveConfirm: 'Diese Unterschrift vom Gerät löschen?',
      signatureLocal: 'Deine Unterschrift bleibt nur auf diesem Gerät.',
      stampLocal: 'Deine Stempel bleiben nur auf diesem Gerät.',
      tipSign:
        'Unterschreiben: Zeichne deine Unterschrift einmal, dann ist sie in jedem Dokument zur Hand. Sie bleibt nur auf diesem Gerät.',
      insertFiles: 'Dateien vom Gerät',
      backupPartial: (what) => `Nicht wiederhergestellt: ${what}. Gib Speicher auf dem Gerät frei und lade die Sicherung erneut.`,
    },
    mouse: {
      coverHint: 'Ziehe mit der Maus über die Seite, um etwas abzudecken. Schwarz entfernt Daten dauerhaft.',
      penHint: 'Zeichne mit der Maus auf der Seite.',
      highlightHint: 'Ziehe mit der Maus über den Text, um ihn zu markieren.',
      textMarkHint: 'Mit der Maus über die Wörter fahren.',
      shapeHint: 'Ziehe mit der Maus von Ecke zu Ecke.',
      eraserHint: 'Ziehe mit der Maus über eine Zeichnung, um sie zu löschen.',
      signatureDrawHint: 'Unterschreibe mit der Maus im Feld.',
      signatureHelpImage:
        'Eine mit der Maus gezeichnete oder von einem Foto übernommene Unterschrift ist ein Bild auf dem Dokument, wie eine Unterschrift auf einem gescannten Blatt. Sie ist keine elektronische Signatur (qualifiziert, Vertrauensprofil oder e-ID).',
      fixManualHint: 'Fahre mit der Maus über die alten Wörter und schreibe dann die neuen.',
      tipZoom: 'Vergrößern: Strg + Mausrad oder Doppelklick.',
      tipStraighten:
        'Verschiebe die Skala mit der Maus, bis der Text parallel zum Raster läuft. „0°“ setzt zurück, „Auto“ begradigt von selbst.',
      straightenHint: 'Verschiebe die Skala mit der Maus, bis die Textzeilen parallel zum Raster laufen.',
      splitTip: 'Klicke auf die Schere zwischen den Seiten, um dort zu schneiden oder den Schnitt aufzuheben.',
      docsSortTurn: 'Noch einmal klicken, um die Reihenfolge umzukehren',
      footerTapHint: 'Klicke auf eine Stelle der Seite, um dort etwas hinzuzufügen',
      openInSafariHint: 'Klicke auf ⋯ in der Bildschirmecke und wähle „In Safari öffnen“.',
      rotateHint: 'Klicke auf eine Seite, um sie zu drehen',
      wordStrikeHint: 'Klicke auf das Wort, das nicht zutrifft. Ich streiche es durch.',
      wordCircleHint: 'Klicke auf die Antwort, die du einkreisen willst.',
      writeHint:
        'Klicke auf die Seite oder ihre gepunktete Linie: Der Text setzt sich selbst auf die Linie. Zweimal auf einen Text klicken, um ihn zu ändern.',
      tickHint: 'Klicke auf ein Kästchen oder eine Stelle der Seite.',
      dateHint: 'Klicke auf die Stelle, wo das heutige Datum hin soll.',
      numHint: (n) => `Klicke auf eine Stelle. Nächste Nummer: ${n}`,
      shotsHint: 'Klicke ✕ bei einem misslungenen Foto. Der Rest geht mit „Fertig“ weiter.',
      tipFixText: 'Klicke auf das Wort, das du ändern willst. Ich schreibe das neue in derselben Farbe und Größe, auf der Papierfarbe.',
      fixTextHint: 'Klicke auf das Wort, das du ändern willst. Farbe, Größe und Hintergrund passe ich an das Original an.',
      fixPickHint: 'Klicke auf die Seite mit dem Text, den du korrigieren willst.',
      tipEditor:
        'Klicke auf eine Seite, um sie anzusehen und zu bearbeiten. Ein Rechtsklick öffnet ihr Menü: Drehen, Duplizieren, Filter, Löschen. Halten und verschieben ändert die Reihenfolge.',
      tipCheck: (n, reasons) => de.tipCheck(n, reasons).replace('Tippe', 'Klicke'),
      detectBlankHint: 'Leere Blätter werden markiert, damit du sie mit einem Klick entfernen kannst.',
      backupReady: (n, size) => de.backupReady(n, size).replace('Tippe', 'Klicke'),
    },
  },
  es: {
    big: {
      homeTagline: 'Escáner y editor de PDF',
      privacyNote: 'Los documentos se procesan en tu dispositivo.',
      welcomeLead: 'Tu escáner y editor de PDF.',
      welcomePoints: ['Haz una foto de una hoja o abre un archivo.', 'Yo enderezo y giro las páginas.', 'Todo se queda en tu dispositivo.'],
      docTextReadingHint: 'Los escaneos se leen en este dispositivo; con muchas páginas tarda un poco.',
      docRemove: 'Borrar del dispositivo',
      docRemoveConfirm: (name) => `¿Borrar «${name}» del dispositivo? No se puede deshacer.`,
      cameraFailed: 'No se pudo iniciar la cámara en la app. Puedes hacer la foto con la cámara del dispositivo.',
      cameraPhone: 'Cámara del dispositivo',
      stampOwnRemoveConfirm: '¿Borrar este sello del dispositivo?',
      signatureRemove: 'Borrar del dispositivo',
      signatureRemoveConfirm: '¿Borrar esta firma del dispositivo?',
      signatureLocal: 'Tu firma se guarda solo en este dispositivo.',
      stampLocal: 'Tus sellos se guardan solo en este dispositivo.',
      tipSign: 'Firmar: dibuja tu firma una vez y la tendrás a mano en cada documento. Solo se guarda en este dispositivo.',
      insertFiles: 'Archivos del dispositivo',
      backupPartial: (what) => `No se pudo restaurar: ${what}. Libera espacio en el dispositivo y vuelve a cargar la copia.`,
    },
    mouse: {
      coverHint: 'Arrastra el ratón sobre la página para tapar una parte. El negro oculta los datos para siempre.',
      penHint: 'Dibuja en la página con el ratón.',
      highlightHint: 'Arrastra el ratón sobre el texto para resaltarlo.',
      textMarkHint: 'Arrastra el ratón por las palabras de la página.',
      shapeHint: 'Arrastra el ratón de esquina a esquina.',
      eraserHint: 'Arrastra el ratón sobre un dibujo para borrarlo.',
      signatureDrawHint: 'Firma con el ratón dentro del recuadro.',
      signatureHelpImage:
        'Una firma dibujada con el ratón o tomada de una foto es una imagen en el documento, como una firma en una hoja escaneada. No es una firma electrónica (cualificada, de perfil de confianza ni de DNI electrónico).',
      fixManualHint: 'Arrastra el ratón sobre las palabras antiguas y escribe las nuevas.',
      tipZoom: 'Amplía: Ctrl + rueda del ratón o doble clic.',
      tipStraighten:
        'Mueve la regla con el ratón hasta que el texto quede paralelo a la cuadrícula. «0°» vuelve al inicio, «Auto» endereza solo.',
      straightenHint: 'Mueve la regla con el ratón hasta que las líneas de texto queden paralelas a la cuadrícula.',
      splitTip: 'Haz clic en las tijeras entre páginas para cortar ahí o deshacer el corte.',
      docsSortTurn: 'Haz clic otra vez para invertir el orden',
      footerTapHint: 'Haz clic en un lugar de la página para añadir algo ahí',
      openInSafariHint: 'Haz clic en ⋯ en la esquina de la pantalla y elige «Abrir en Safari».',
      rotateHint: 'Haz clic en una página para girarla',
      wordStrikeHint: 'Haz clic en la palabra que no corresponde. La tacharé.',
      wordCircleHint: 'Haz clic en la respuesta que quieres rodear con un círculo.',
      writeHint:
        'Haz clic en la página o en su línea de puntos: el texto se coloca solo sobre la línea. Haz doble clic en un texto para cambiarlo.',
      tickHint: 'Haz clic en una casilla o en un lugar de la página.',
      dateHint: 'Haz clic en la página donde debe ir la fecha de hoy.',
      numHint: (n) => `Haz clic en un punto. Siguiente número: ${n}`,
      shotsHint: 'Haz clic en ✕ en una foto fallida. El resto sigue con «Listo».',
      tipFixText: 'Haz clic en la palabra que quieres cambiar. Escribo la nueva con el mismo color y tamaño, sobre el color del papel.',
      fixTextHint: 'Haz clic en la palabra que quieres cambiar. Ajusto el color, el tamaño y el fondo al original.',
      fixPickHint: 'Haz clic en la página con el texto que quieres corregir.',
      tipEditor:
        'Haz clic en una página para verla y editarla. Haz clic derecho para su menú: Girar, Duplicar, Filtro, Eliminar. Mantén y mueve para cambiar el orden.',
      tipCheck: (n, reasons) => es.tipCheck(n, reasons).replace('Toca aquí', 'Haz clic aquí'),
      detectBlankHint: 'Las hojas en blanco se marcan para quitarlas con un clic.',
      backupReady: (n, size) => es.backupReady(n, size).replace('Toca', 'Haz clic en'),
    },
  },
};

/** The texts that differ from the dictionary on this device. */
export function deviceTexts(lang: Lang, d: Device = detectDevice()): Texts {
  const t = DEVICE_TEXTS[lang];
  return { ...(d.big ? t.big : {}), ...(d.mouse ? t.mouse : {}) };
}
