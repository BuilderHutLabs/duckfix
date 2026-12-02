# Narzędzia PDF — projekt

**Data:** 2026-12-02 · **Wariant:** C (narzędzia na starcie + te same w edytorze) · **Makieta:** zaakceptowana („Tak, rozpisz plan”)

## Po co

Użytkownik chce, żeby DuckFix umiał „więcej”: kompresować, szyfrować, konwertować, łączyć, dzielić, zmieniać i usuwać strony. Przegląd kodu pokazał, że **większość tego już istnieje**, ale jest schowana w opcjach „Zapisz PDF” albo w trybie zaznaczania — nikt jej nie znajdzie. Cel: wyciągnąć te funkcje na wierzch jako wyraźne narzędzia i dorobić to, czego naprawdę brakuje.

## Cele

- Na ekranie startowym sekcja **Narzędzia PDF**: 8 kafelków (Kompresuj, Zaszyfruj, Połącz, Podziel, Usuń strony, Kolejność stron, Konwertuj, Odblokuj).
- Kafelek = wybór pliku → edytor z **od razu otwartym narzędziem** (jeden cel, jeden przycisk).
- W edytorze pod „⋯” te same narzędzia w siatce, dla otwartego dokumentu (zamiast „Połącz” — „Dołącz plik”).
- Ikona ustawień to prawdziwa zębatka (dziś jest narysowana jak słoneczko).
- Nowe: zmiana kolejności stron przeciąganiem, otwieranie PDF z hasłem (Odblokuj), własny limit rozmiaru.

## Poza zakresem

- Zmiana wyglądu aplikacji (warianty „premium” odrzucone — zostaje obecny wygląd).
- PDF → Word/Excel (bez internetu daje słabe wyniki).
- Szacowanie rozmiaru po kompresji **przed** zapisem (wymagałoby próbnej kompresji każdej opcji — wolne na słabym telefonie). Zamiast tego po zapisie komunikat „było X, jest Y”.

## Czego nie wolno zepsuć

- Dzisiejsze ścieżki: „Skanuj aparatem”, „Otwórz PDF lub zdjęcia”, pełne okno „Zapisz PDF” z wszystkimi opcjami — działają jak dotąd.
- Przytrzymanie strony nadal pokazuje podgląd (dlatego przeciąganie działa tylko w trybie „Kolejność stron”).
- Wszystko dzieje się w telefonie, nic nie jest wysyłane.

## Jak to działa (decyzje)

### Ekran startowy
Obecny układ zostaje (kaczka, poświata, panel z „Skanuj aparatem” i „Otwórz PDF lub zdjęcia”, „Prywatnie i bezpiecznie”). Między przyciskami a informacją o prywatności dochodzi nagłówek „Narzędzia PDF” i siatka 4×2 kafelków z kolorową ikoną i podpisem (jak na makiecie). Na niskim ekranie panel może się przewijać, kaczka zmniejsza się — panel nie może zasłaniać przycisków.

### Narzędzie = „tryb” edytora
Wspólny mechanizm: stan `tool` w sklepie aplikacji (`'compress' | 'encrypt' | 'merge' | 'split' | 'delete' | 'reorder' | 'convert' | 'unlock' | null`). Kafelek na starcie ustawia `tool`, otwiera wybór plików, po wczytaniu edytor uruchamia narzędzie. Z „⋯” w edytorze narzędzie startuje od razu na otwartym dokumencie.

| Narzędzie | Co widzi użytkownik | Na czym stoi |
|---|---|---|
| Kompresuj | okno „Kompresuj PDF”: rozmiar teraz, opcje Lekko / Do maila / Do urzędu / Własny limit, przycisk „Kompresuj i zapisz”; po zapisie „było X MB, jest Y MB” | istniejące `size` (best/mail/office) + nowe `custom` |
| Zaszyfruj | okno „Zaszyfruj PDF”: pole hasła (pokaż/ukryj), ostrzeżenie, że hasła nie da się odzyskać, „Zaszyfruj i zapisz” | istniejące hasło przy zapisie |
| Połącz | wybór wielu plików (PDF i zdjęcia) → edytor z podpowiedzią „Ułóż kolejność i zapisz” | istniejące łączenie przy otwieraniu |
| Podziel | okno „Podziel PDF”: Każda strona osobno / Wybrane strony (zakres lub numery) | istniejące `split` i zakres stron |
| Usuń strony | edytor w trybie zaznaczania; zaznaczone strony czerwone; pasek „Anuluj” / „Usuń N stron”; podpowiedź „Usuń puste (n)”, gdy są puste | istniejące zaznaczanie, usuwanie, wykrywanie pustych |
| Kolejność stron | edytor w trybie przeciągania (przytrzymaj i przesuń), pasek „Gotowe” | istniejące `movePage` + dnd-kit (dziś wyłączone) |
| Konwertuj | okno „Konwertuj”: Na JPG (każda strona jako zdjęcie) / Na PDF (zdjęcia → PDF) | istniejący format `jpg` i import zdjęć |
| Odblokuj | przy PDF z hasłem pytanie o hasło zamiast błędu; po otwarciu zapis bez hasła | **nowe** (pdf.js + @cantoo/pdf-lib z hasłem) |

Szczegóły zachowania:
- Anulowanie wyboru pliku lub zamknięcie okna narzędzia czyści `tool` (zwykły edytor, nic się nie zapisuje).
- Po zapisie w narzędziu dzieje się to samo co po zwykłym zapisie (komunikat, plik w Pobranych, dokument na liście „Moje”).
- Powrót na start (`goHome`) czyści `tool`.
- „Konwertuj → Na PDF” z kafelka: wybór zdjęć, potem zwykły zapis PDF.

Okna narzędzi to **jedno okno zapisu w wariancie narzędzia** (te same funkcje zapisu, pokazana tylko potrzebna część, własny tytuł i przycisk) — nie nowe ścieżki zapisu.

### Odblokuj — ograniczenie
Odblokować można tylko plik, do którego **znasz hasło** (to nie łamanie zabezpieczeń). Złe hasło → komunikat i ponowna próba. Wymaga sprawdzenia na prawdziwym pliku, czy biblioteka odszyfruje każdy rodzaj zabezpieczenia (RC4/AES); jeśli nie — czytelny komunikat zamiast błędu.

### Własny limit
Opcja „Własny limit” z polem w MB (0,5–50). Zapamiętywana jak inne opcje zapisu.

## Podejścia rozważone

1. **A: osobne narzędzia na starcie** (każde własny ekran) — duplikowałoby edytor i zapis.
2. **B: tylko w edytorze** — mniej pracy, ale nic nie zyskuje na widoczności.
3. **C: kafelki na starcie prowadzą do edytora z włączonym narzędziem** — wybrane: widoczność A bez budowania drugiej aplikacji. Okna narzędzi to warianty istniejącego okna zapisu.

## Zostawione wykonawcy (moje decyzje, do sprawdzenia)

- Kolory ikon kafelków jak na makiecie; ikony rysowane w tym samym stylu co obecne (`icons.tsx`).
- „Wszystkie” przy nagłówku narzędzi pomijam (8 kafelków mieści się w całości).
- Kolejność kafelków jak na makiecie.
- Teksty w 4 językach (pl, en, de, es), jak cała aplikacja.
