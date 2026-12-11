import type { Box, Doc, Page } from '../model/document';
import type { PersonalKind } from '../edit/personal';
import type { ExportOptions } from '../export/options';
import type { SourceFile } from '../import/importFiles';
import type { DocMeta, Folder } from '../storage/library';

/* What the app's state looks like (the store itself is in store.ts). */

export type Phase = 'home' | 'analyzing' | 'review';

/** "Zamaż dane": one piece of personal data found, where it is. */
export interface FoundPersonal {
  pageId: string;
  kind: PersonalKind;
  box: Box;
}

/** A note of the review screen: what it is (colour), a title, a line under it, the saved file. */
export interface NoticeCard {
  notice: string;
  kind: 'success' | 'info' | 'warn';
  title: string;
  detail?: string;
  file?: File;
  /** "Cofnij" on the note takes the change back (pages removed). */
  undo?: boolean;
  /** A PDF was shared (iPhone's share menu, "Wyślij"): the note links to signing it with podpis zaufany. */
  trustedSign?: boolean;
  /** A plain save that went well: shown as the "Zapisano" sheet (first page, size, pages) instead of a note. */
  /** `from` → `to` (bytes): the file was made smaller on purpose, so "Zapisano" shows how much. */
  saved?: { name: string; size: string; pages: number; page: Page; from?: number; to?: number };
}

/** "Narzędzia PDF": what the user set out to do (a tile on the start screen, or ⋯ in the editor). */
export type Tool =
  | 'fix'
  | 'compress'
  | 'encrypt'
  | 'merge'
  | 'split'
  | 'number'
  | 'text'
  | 'create'
  | 'idcopy'
  | 'fixtext'
  | 'delete'
  | 'reorder'
  | 'convert'
  | 'unlock'
  | 'redact'
  | 'sign';
/** Tools shown as the save sheet with only their part of it. */
export const SHEET_TOOLS: readonly Tool[] = ['compress', 'encrypt', 'split', 'convert'];

export interface AppState {
  phase: Phase;
  doc: Doc;
  sources: Map<string, SourceFile>;
  progress: { done: number; total: number };
  selection: Set<string>;
  selecting: boolean;
  /** "Obróć": a tap turns the page (with `selecting`: picked pages are turned together). */
  rotating: boolean;
  filterFlagged: boolean;
  /** Page shown in the full-screen preview. */
  previewId: string | null;
  /** The preview opens straight in "Edytuj" with this tool ("Popraw tekst" from the start screen; 'edit': no tool). */
  previewTool: 'fixText' | 'sign' | 'cover' | 'edit' | null;
  /** "Podpisz": after signing, the save sheet comes up as the preview closes. */
  signFlow: boolean;
  /** "Popraw tekst" on a document of many pages: the page is chosen first (a tap in the grid). */
  fixPick: boolean;
  /** When a file was last saved or shared (the main button ticks): a time, or 0. */
  savedAt: number;
  /** "Kompresuj": how big the file was and is, shown under its notice (counting down). */
  sizeChange: { from: number; to: number; notice: string } | null;
  /** How the current notice is shown: a title, a short line under it, its kind, and the file it is about. */
  noticeCard: NoticeCard | null;
  canUndo: boolean;
  canRedo: boolean;
  busy: 'opening' | 'exporting' | 'backup' | null;
  /** What the last "Kopia zapasowa" did, shown in the settings (the start screen has no notes); its file to share. */
  /** 'ready': made, still to be saved by the person (iPhone: through the share menu). */
  backupNote: { kind: 'success' | 'ready' | 'error'; title: string; detail?: string; file?: File } | null;
  /** Pages written so far while exporting; `shrink`: the file came out too big and is being saved again smaller. */
  exportProgress: { done: number; total: number; ocr: boolean; shrink?: boolean } | null;
  /** Exported PDF waiting for the user's tap on "Udostępnij / Zapisz". */
  exportReady: File | File[] | null;
  /** The ready file came from "Wyślij" (the button says so); else from saving on iPhone/iPad. */
  exportSend: boolean;
  /** "Wyślij" is offered (the phone's share menu takes files). */
  canShareFiles: boolean;
  /** "Zapisz PDF" opened the save options sheet. */
  saveSheetOpen: boolean;
  /** The ⋯ menu is open (the duck's tips keep quiet meanwhile). */
  menuOpen: boolean;
  /** Pages the save sheet saves (select mode); null = the whole document. */
  saveSheetIds: string[] | null;
  /** "Podziel": the pages of each new file, chosen on the Podziel screen (the save sheet saves them). */
  splitParts: string[][] | null;
  /** Camera photo waiting on the crop screen. */
  scanPhoto: File | null;
  /** More camera photos waiting for the crop screen after this one (several pages in a row). */
  scanQueue: File[];
  /** How many photos this crop round has in all (for "Zdjęcie 2 z 3"). */
  scanTotal: number;
  /** Photos of the round that are the front and back of a card ("Dowód"): together they become one page. */
  scanCardFiles: File[];
  /** Pages the "Wygląd stron" sheet applies to (open while set). */
  filterSheetIds: string[] | null;
  /** Where the cropped photo goes: a page index, or null for the end / a new document. */
  scanIndex: number | null;
  /** Last choices in the save sheet (remembered). */
  exportOptions: ExportOptions;
  error: string | null;
  /** Short confirmation, e.g. where the saved file went. */
  notice: string | null;
  /** What opening did by itself ("Obróciłem 3 strony i wyprostowałem 2"), with "Cofnij". */
  autoFixed: { turned: number; straightened: number } | null;
  deskew: boolean;
  /** Turn pages found sideways or upside down (off: they keep the way they are in the file). */
  autoRotate: boolean;
  /** Mark blank pages ("Pusta?", one-tap removal); off: they are not looked for. */
  detectBlank: boolean;
  /** Grows when the saved settings were replaced (a backup loaded): the settings screen reads them anew. */
  settingsEpoch: number;
  /** A document from an earlier visit is stored and can be restored (shown on Home). */
  restorable: boolean;
  /** "Moje dokumenty": every document kept on this phone, newest first. */
  library: DocMeta[];
  /** The folders the user made in "Moje dokumenty", in the order they were made. */
  folders: Folder[];
  /** "Numeracja i stopka" is open. */
  footerSheetOpen: boolean;
  /** "Tekst całego dokumentu" is open. */
  docTextOpen: boolean;
  /** The "Moje dokumenty" list is open. */
  docsOpen: boolean;
  diagnostics: boolean;
  /** The text recognition is still getting ready (the first analysis waits for it). */
  preparing: boolean;
  /** The PDF tool in use. */
  tool: Tool | null;
  /** A locked PDF waits for its password: its name, and whether the last one typed was wrong. */
  passwordAsk: { name: string; wrong: boolean } | null;
}
