# Narzędzia PDF — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sekcja „Narzędzia PDF” na starcie i pod „⋯” w edytorze; kafelek otwiera plik z od razu włączonym narzędziem; zębatka zamiast „słoneczka”; nowe: kolejność stron, odblokowanie PDF z hasłem, własny limit rozmiaru.

**Architecture:** Jeden stan `tool` w sklepie (`src/ui/store.ts`). Narzędzia „okienkowe” (Kompresuj, Zaszyfruj, Podziel, Konwertuj) to wariant istniejącego `SaveSheet` — ta sama ścieżka zapisu, pokazana tylko potrzebna część. Narzędzia „trybowe” (Usuń strony, Kolejność stron) to tryby siatki stron. Odblokuj to pytanie o hasło przy imporcie.

**Tech Stack:** React + TS + Vite, Vitest + Testing Library, pdf.js, @cantoo/pdf-lib, dnd-kit.

**Spec:** `docs/superpowers/specs/2026-12-02-narzedzia-pdf-design.md`

## Global Constraints

- Teksty zawsze w 4 językach: `src/i18n/{pl,en,de,es}.ts`.
- Obecny wygląd zostaje; nowe elementy w istniejących tokenach CSS (`--card`, `--fill`, `--accent`, …) i stylu ikon z `src/ui/icons.tsx`.
- Dzisiejsze ścieżki (Skanuj, Otwórz, pełne „Zapisz PDF”) bez zmian w działaniu.
- Przytrzymanie strony = podgląd; przeciąganie tylko w trybie „Kolejność stron”.
- Nic nie wychodzi z telefonu.
- Commity bez dopisku „Co-Authored-By”. Wysyłka na duckfix-v2 tylko po „Tak” użytkownika; żywy DuckFix tylko na wyraźną prośbę.
- Formatowanie tylko zmienionych plików: `npx prettier --single-quote --print-width 140 --write <pliki>`.

## Review Focus

1. Anulowany wybór pliku po kliknięciu kafelka — `tool` musi się wyczyścić, start działa normalnie.
2. Narzędzie z kafelka na pliku, który się nie wczytał (uszkodzony, nieobsługiwany) — błąd jak dziś, `tool` czyszczony.
3. „Usuń strony” zaznaczające wszystkie strony — nie wolno zostawić pustego dokumentu (przycisk zablokowany albo pytanie).
4. Tryb „Kolejność stron” a podgląd po przytrzymaniu — po wyjściu z trybu przytrzymanie znowu pokazuje podgląd.
5. Złe hasło przy „Odblokuj” i anulowanie pytania o hasło — komunikat, ponowna próba, brak wiszącego „Otwieram…”.

---

## Etap 1 — zębatka i narzędzia „okienkowe” (wysyłka na v2 po etapie)

### Task 1: Zębatka zamiast „słoneczka”

**Files:** Modify `src/ui/icons.tsx:54-59`; Test `tests/ui/home.test.tsx`

- [ ] **Step 1:** Test `the settings button shows a cog, not a sun`: renderuje `Home`, bierze `svg` przycisku `strings.settings`, oczekuje ścieżki z łukami (`/[Aa]/` w atrybucie `d`) i braku samych promieni (`d` nie równa się obecnemu `M12 2.5v3…`).
- [ ] **Step 2:** `npx vitest run tests/ui/home.test.tsx` → FAIL.
- [ ] **Step 3:** Przerysuj `IconGear` jako koło zębate (obrys z zębami + kółko w środku), viewBox 24, ten sam `Svg`.
- [ ] **Step 4:** Test → PASS; zrzut ekranu startu na telefonie (podgląd 375×812).
- [ ] **Step 5:** Commit `fix(ui): settings icon is a cog (it looked like a sun)`.

### Task 2: Stan narzędzia w sklepie

**Files:** Modify `src/ui/store.ts`; Test `tests/ui/store.test.ts`

**Interfaces — Produces:**
- `export type Tool = 'compress' | 'encrypt' | 'merge' | 'split' | 'delete' | 'reorder' | 'convert' | 'unlock';`
- stan `tool: Tool | null` (start `null`)
- `setTool(tool: Tool | null): void`
- `runTool(tool: Tool): void` — na otwartym dokumencie: okienkowe → `openSaveSheet()` z `tool`; `delete` → tryb zaznaczania; `reorder` → tryb kolejności; `merge` → wybór plików do dołączenia.

- [ ] **Step 1:** Testy: `goHome clears the tool`, `closing the save sheet clears the tool`, `runTool('compress') opens the save sheet with the tool set`, `runTool('delete') turns on selecting`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Dodaj stan i akcje; `goHome`, `closeSaveSheet` i wyjście z trybów zerują `tool`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(tools): one tool state in the store`.

### Task 3: Okno zapisu w wariancie narzędzia + własny limit

**Files:** Modify `src/ui/SaveSheet.tsx`, `src/export/options.ts`, `src/ui/store.ts` (komunikat po zapisie), `src/i18n/*.ts`; Test `tests/ui/savesheet.test.tsx`, `tests/export/options.test.ts` (jeśli brak — utwórz)

**Interfaces — Consumes:** `tool` z Task 2. **Produces:** `ExportSize` rozszerzony o `'custom'` + `ExportOptions.customMb: number` (domyślnie 2; zakres 0,5–50); `SIZE_LIMIT` liczony funkcją `sizeLimit(opts)`.

Wariant wg `tool`:
- `compress` → tytuł „Kompresuj PDF”, rozmiar pliku teraz (suma rozmiarów źródeł), opcje Lekko/Do maila/Do urzędu/Własny limit (+ pole MB), przycisk „Kompresuj i zapisz”.
- `encrypt` → „Zaszyfruj PDF”, pole hasła włączone od razu, przycisk zablokowany bez hasła, „Zaszyfruj i zapisz”.
- `split` → „Podziel PDF”: Każda strona osobno / Wybrane strony (istniejący zakres/numery), „Podziel i zapisz”.
- `convert` → „Konwertuj”: Na JPG / Na PDF (format), „Konwertuj i zapisz”.
- `null` → okno jak dziś (bez zmian).

Po zapisie z `compress`: komunikat „Zapisano „{nazwa}”: było {X}, jest {Y}.”

- [ ] **Step 1:** Testy: dla każdego `tool` właściwy tytuł i przycisk oraz brak niepotrzebnych sekcji; `encrypt` blokuje przycisk bez hasła; `custom` 2 MB przekazuje limit 2 000 000 do eksportu; wczytanie zapisanych opcji z `custom`; zwykłe okno (`tool: null`) ma wszystkie dotychczasowe sekcje; komunikat „było/jest” po kompresji.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementacja (ta sama funkcja zapisu, różni się tylko widok i domyślne opcje); teksty w 4 językach.
- [ ] **Step 4:** Run → PASS; cały zestaw testów zielony.
- [ ] **Step 5:** Commit `feat(tools): save sheet as Kompresuj / Zaszyfruj / Podziel / Konwertuj; own size limit`.

### Task 4: Sekcja „Narzędzia PDF” na starcie

**Files:** Modify `src/ui/Home.tsx`, `src/ui/icons.tsx` (8 ikon), `src/ui/app.css`, `src/i18n/*.ts`; Test `tests/ui/home.test.tsx`

**Interfaces — Consumes:** `setTool`, `runTool` (Task 2).

Kafelek → `setTool(t)` → wybór pliku (`merge`, `convert`: wiele plików; pozostałe: jeden PDF; `unlock` do Etapu 3 ukryty) → po wczytaniu `runTool(t)`. Anulowanie wyboru (input bez plików / `focus` bez `change`) → `setTool(null)`.

- [ ] **Step 1:** Testy: 8 (na razie 7, bez „Odblokuj”) kafelków z nazwami; klik „Kompresuj” + wybrany PDF → edytor i otwarte okno „Kompresuj PDF”; klik „Usuń strony” → edytor w trybie zaznaczania; nieudany import → błąd i `tool === null`; anulowanie wyboru → `tool === null`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Siatka 4×2 w panelu między przyciskami a „Prywatnie i bezpiecznie”; na niskim ekranie panel przewijany, kaczka mniejsza (media query na wysokość).
- [ ] **Step 4:** Run → PASS; zrzuty startu 375×812 i 360×640 (panel nie zasłania przycisków).
- [ ] **Step 5:** Commit `feat(tools): PDF tools on the start screen`.

### Task 5: Narzędzia pod „⋯” w edytorze

**Files:** Modify `src/ui/MoreMenu.tsx`, `src/ui/app.css`; Test `tests/ui/edit.test.tsx` lub nowy `tests/ui/tools.test.tsx`

- [ ] **Step 1:** Testy: „⋯” pokazuje siatkę narzędzi („Dołącz plik” zamiast „Połącz”, „Zapisz jako JPG” zamiast „Konwertuj”, „Znak wodny”); klik „Kompresuj” zamyka menu i otwiera okno kompresji; dotychczasowe pozycje menu nadal są.
- [ ] **Step 2–4:** FAIL → implementacja → PASS.
- [ ] **Step 5:** Commit `feat(tools): the same tools under ⋯ in the editor`.

**Koniec etapu 1:** `npx vitest run`, `npx tsc --noEmit -p .`, `npx vite build`; pytanie do użytkownika o wysyłkę na v2.

## Etap 2 — tryby stron (wysyłka na v2 po etapie)

### Task 6: Usuń strony

**Files:** Modify `src/ui/ReviewGrid.tsx`, `src/ui/PageThumb.tsx`, `src/ui/ActionBar.tsx`, `src/ui/app.css`, `src/i18n/*.ts`; Test `tests/ui/ReviewGrid.test.tsx`, `tests/ui/blank.test.tsx`

- [ ] **Step 1:** Testy: w trybie `delete` zaznaczone miniatury mają znacznik usuwania; pasek „Anuluj” / „Usuń N stron”; usunięcie działa i da się cofnąć (Cofnij); zaznaczenie wszystkich → przycisk zablokowany z podpowiedzią „Zostaw co najmniej jedną stronę”; przy pustych stronach przycisk „Usuń puste (n)”.
- [ ] **Step 2–4:** FAIL → implementacja (istniejące zaznaczanie i `removeBlankPages`) → PASS.
- [ ] **Step 5:** Commit `feat(tools): Usuń strony mode`.

### Task 7: Kolejność stron

**Files:** Modify `src/ui/ReviewGrid.tsx:23,108`, `src/ui/app.css`, `src/i18n/*.ts`; Test `tests/ui/ReviewGrid.test.tsx`

- [ ] **Step 1:** Testy: w trybie `reorder` `SortableContext` włączony, przytrzymanie nie otwiera podglądu, upuszczenie wywołuje `movePageTo`; pasek „Gotowe” kończy tryb; po wyjściu przytrzymanie znowu otwiera podgląd; poza trybem przeciąganie wyłączone (jak dziś).
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Dwie stałe (`SORTING_ON`, `SORTING_OFF` — stałe obiekty, patrz komentarz przy `SORTING_ENABLED`), wybór wg trybu; w trybie miniatury lekko „unoszą się”, podpowiedź „Przytrzymaj i przesuń stronę”.
- [ ] **Step 4:** PASS; sprawdzenie w przeglądarce (przeciąganie myszą).
- [ ] **Step 5:** Commit `feat(tools): Kolejność stron by dragging`.

**Koniec etapu 2:** testy, tsc, build; pytanie o wysyłkę na v2.

## Etap 3 — Odblokuj (wysyłka na v2 po etapie)

### Task 8: Sprawdzenie, czy biblioteki odszyfrują PDF

**Files:** tymczasowy test `tests/import/unlock.spike.test.ts` (usunięty po zadaniu)

- [ ] **Step 1:** Zaszyfruj mały PDF istniejącym `encryptPdf` (`src/export/encrypt.ts`), wczytaj przez pdf.js z `password` i przez `@cantoo/pdf-lib` `PDFDocument.load(bytes, { password })`; zapisz odszyfrowane bajty i wczytaj je bez hasła.
- [ ] **Step 2:** Zapisz wynik w ledgerze: działa / nie działa (RC4, AES-128, AES-256). Jeśli nie działa — Task 9 robi tylko czytelny komunikat zamiast funkcji i zgłasza to użytkownikowi.

### Task 9: Pytanie o hasło przy imporcie

**Files:** Modify `src/import/importFiles.ts:44`, `src/ui/store.ts`, `src/ui/Home.tsx` (kafelek „Odblokuj”), nowy `src/ui/PasswordPrompt.tsx`, `src/i18n/*.ts`; Test `tests/import/importFiles.test.ts`, `tests/ui/home.test.tsx`

**Interfaces — Produces:** `importFiles(files, opts?: { passwords?: Map<File, string> })`; błąd `encrypted` niesie plik, którego dotyczy; `PasswordPrompt` (pole, pokaż/ukryj, „Otwórz”, „Anuluj”).

- [ ] **Step 1:** Testy: PDF z hasłem → okno hasła zamiast błędu; dobre hasło → strony w edytorze, zapis bez hasła; złe hasło → „Złe hasło, spróbuj jeszcze raz”; anulowanie → powrót, bez wiszącego „Otwieram…”; kafelek „Odblokuj” widoczny.
- [ ] **Step 2–4:** FAIL → implementacja (odszyfrowane bajty trafiają do źródła jak zwykły PDF) → PASS.
- [ ] **Step 5:** Commit `feat(tools): Odblokuj — open a PDF with its password`.

**Koniec etapu 3:** testy, tsc, build; pytanie o wysyłkę na v2.
