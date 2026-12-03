# Połącz i Podziel (A + A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Own full-screen editors for "Połącz" (list of files) and "Podziel" (scissors between pages), plus the leftover-notice fix.

**Architecture:** Both screens render in `App` in place of the editor grid while `store.tool` is `'merge'` / `'split'`. They work on the open document (Połącz = groups of consecutive pages with the same `fileId`; Podziel = cut positions between pages) and finish in the existing `SaveSheet`, which keeps the tool so "Anuluj" returns to the screen. Export gets page groups (`parts`).

**Tech Stack:** React 18 + TypeScript, Vite, vitest + Testing Library, dnd-kit (already used).

**Spec:** `docs/superpowers/specs/2026-12-03-polacz-podziel-design.md`

## Global Constraints

- Texts in 4 languages (`src/i18n/pl.ts`, `en.ts`, `de.ts`, `es.ts`); Polish copy as in the spec.
- Format only changed files: `npx prettier --single-quote --print-width 140 --write <files>`.
- No Claude attribution in commits.
- Look consistent with the editor: `.toolbar`, `.btn-icon`, `.grid/.cell/.thumb`, `.action-bar` + `.btn-primary`, `.segmented`.

## Review Focus

- One file chosen through "Połącz": the screen shows it, the button is disabled with a hint, "Dodaj pliki" works.
- A file whose pages are not next to each other (moved in the editor) shows as two cards; moving still keeps every page.
- "Anuluj" in the save sheet returns to the Połącz / Podziel screen, not to the editor.
- A 1-page document in Podziel: no scissors, button disabled.
- "Co N stron" with N ≥ number of pages: one part, button disabled; N never below 2.

---

### Task 1: Leftover notice

**Files:** Modify `src/ui/store.ts` (`load`, `goHome`); Test `tests/ui/tools.test.tsx`

- [ ] Test `the Połącz hint does not stay for the next document`: open 2 files with `'merge'`… after Task 2 the hint is gone, so test the generic case: set a notice (`store.runTool('unlock')` sets `unlockedNotice`), `store.goHome()`, `store.open([file])` → `store.getState().notice` is `null`.
- [ ] Run, see it fail; add `notice: null` to the state set in `load()` and in `goHome()`; run, pass.

### Task 2: Store support

**Files:** Modify `src/ui/store.ts`; Test `tests/ui/store.test.ts`

**Produces:**
- `reorderPages(ids: string[]): void` — commits the pages in that order (undoable); ignored unless `ids` is exactly the current set.
- `splitInto(parts: string[][]): void` — stores `splitParts` and opens the save sheet (tool stays `'split'`).
- state `splitParts: string[][] | null`.
- `export(opts, extra)` accepts `extra.parts?: string[][]` → one PDF per group, named `${base} ${i + 1}.pdf`.
- `runTool('split')` and `runTool('merge')` only set `tool` (no sheet, no notice); `'split'` leaves `SHEET_TOOLS`.
- `closeSaveSheet()` keeps `tool` when it is `'merge'` or `'split'` (clears `splitParts`).
- `defaultFileName(plain = false)`: `plain` → the name without " (poprawiony)".

- [ ] Tests: `reorderPages` reorders and `undo` restores; a wrong id set is ignored; `splitInto([[p1,p2],[p3]])` then `export(...)` with `parts` calls `exportPdf` twice with those pages and downloads `Nazwa 1.pdf`, `Nazwa 2.pdf`; `closeSaveSheet` with tool `'split'` keeps `tool === 'split'`.
- [ ] Implement, run, pass.

### Task 3: Połącz screen

**Files:** Create `src/ui/MergeScreen.tsx`, `src/ui/useThumb.ts`; Modify `src/ui/App.tsx`, `src/ui/app.css`, i18n; Test `tests/ui/merge.test.tsx`

**Consumes:** `reorderPages`, `rotate`, `remove`, `insertAt`, `setScanPhoto`, `openSaveSheet`, `endTool`.
**Produces:** `fileGroups(pages: Page[]): { fileId: string; pages: Page[] }[]` (exported for tests); `useThumb(cache, page, source): ThumbState | undefined`.

- [ ] Tests (importFiles fake returns two sources `Umowa.pdf` (3 pages), `Aneks.pdf` (2)): the screen (heading "Połącz PDF") lists two cards in order with "3 strony"; ⋯ → "Przesuń niżej" puts Aneks first and the document order follows; "Usuń z listy" leaves one card and disables "Połącz w jeden PDF" with the hint; the button opens the save sheet and its "Anuluj" shows the Połącz screen again; ✕ shows the editor (tool null); `fileGroups` splits non-adjacent pages of one file into two groups.
- [ ] Implement: cards with dnd-kit vertical sortable (touch hold 150 ms), ⋯ action sheet (`role="menu"`), `+ Dodaj pliki`, bottom bar summary + button.
- [ ] Run, pass; prettier; commit.

### Task 4: Podziel screen

**Files:** Create `src/ui/SplitScreen.tsx`, `src/ui/splitParts.ts`; Modify `src/ui/App.tsx`, `src/ui/SaveSheet.tsx`, `src/ui/app.css`, i18n; Test `tests/ui/split.test.ts`, `tests/ui/splitScreen.test.tsx`

**Produces:** `cutsFor(mode: 'each' | 'cuts' | 'every', n: number, cuts: Set<number>, every: number): Set<number>`; `partsOf(pageIds: string[], cuts: Set<number>): string[][]` (cut `i` = before page index `i`, 1..n-1).

- [ ] Unit tests: `cutsFor('each', 4)` = {1,2,3}; `cutsFor('every', 9, _, 4)` = {4,8}; `cutsFor('every', 3, _, 5)` = {}; `partsOf([a..e], {2})` = [[a,b],[c,d,e]].
- [ ] Screen tests (5 pages): starts on "Nożyczkami" with the button disabled ("Wybierz miejsca cięcia"); tapping "Tnij przed stroną 3" enables "Podziel na 2 pliki" and shows chips "1–2", "3–5"; "Co stronę" → "Podziel na 5 plików"; "Co N stron" with + / − (min 2); the button opens the save sheet titled "Podziel PDF" with the parts summary and a name without "(poprawiony)", "Anuluj" returns; a 1-page document shows no scissors.
- [ ] Implement; SaveSheet split variant shows the summary instead of the old each/pick segment and passes `parts: splitParts`.
- [ ] Run all tests, `tsc`, `vite build`; prettier; commit.

### Task 5: Check and ship

- [ ] Browser at 375×812, light and dark: both screens, add file, reorder, cut, save.
- [ ] Push to duckfix-v2 and duckfix (user said "wysyłamy zmiany na v2 i duckfix"), watch both runs.
