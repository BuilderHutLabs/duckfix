import { storageKey } from '../config';

/** "Rozmiar pliku": full quality, or smaller until the file fits a limit ("custom": the user's own). */
export type ExportSize = 'best' | 'mail' | 'office' | 'custom';
export const EXPORT_SIZES: ExportSize[] = ['best', 'mail', 'office', 'custom'];
/** "Własny limit": the MB the user may choose, and the first suggestion. */
export const CUSTOM_MB_MIN = 0.5;
export const CUSTOM_MB_MAX = 50;
export const CUSTOM_MB_DEFAULT = 2;
/**
 * The limit of each size (bytes, the way sizes are shown: 1 MB = 1 000 000 B). "Do maila" stays
 * under 18 MB: mail grows an attachment by about a third on the way, and 25 MB is the usual limit.
 */
const SIZE_LIMIT: Record<Exclude<ExportSize, 'custom'>, number> = { best: Infinity, mail: 17_990_000, office: 4_990_000 };
/** Quality level the first try starts at (0 = full quality, see LEVELS in rasterize). */
const SIZE_START: Record<Exclude<ExportSize, 'custom'>, number> = { best: 0, mail: 0, office: 1 };

/** Choices in the save sheet, remembered between saves. */
export interface ExportOptions {
  size: ExportSize;
  /** "Tekst do wyszukiwania": an invisible OCR text layer on image pages. */
  ocr: boolean;
  /** PDF, or every page as a JPG picture. */
  format: 'pdf' | 'jpg';
  /** "Własny limit" in MB (used when `size` is 'custom'). */
  customMb?: number;
}

/** The size limit in bytes (a little under the MB shown, like the fixed sizes). */
export function sizeLimit(o: ExportOptions): number {
  return o.size === 'custom' ? Math.round((o.customMb ?? CUSTOM_MB_DEFAULT) * 1_000_000) - 10_000 : SIZE_LIMIT[o.size];
}

/**
 * "JPG": the sizes are picture qualities, not limits (a limit of a mail means little for one picture):
 * "Najlepsza jakość" full, "Średnia" 150 DPI, "Mała" 100 DPI (see LEVELS in rasterize). "Własny limit" stays a limit,
 * for all the pictures together; null for it.
 */
const JPG_LEVEL: Record<Exclude<ExportSize, 'custom'>, number> = { best: 0, mail: 2, office: 4 };
export function jpgLevel(o: ExportOptions): number | null {
  return o.format === 'jpg' && o.size !== 'custom' ? JPG_LEVEL[o.size] : null;
}

/** The quality level the first try starts at: a step smaller for a small limit. */
export function sizeStart(o: ExportOptions): number {
  return o.size === 'custom' ? ((o.customMb ?? CUSTOM_MB_DEFAULT) <= 5 ? 1 : 0) : SIZE_START[o.size];
}

const clampMb = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(CUSTOM_MB_MAX, Math.max(CUSTOM_MB_MIN, v)) : CUSTOM_MB_DEFAULT;

export const EXPORT_KEY = storageKey('duckfix-export');
export const DEFAULT_EXPORT_OPTIONS: ExportOptions = { size: 'best', ocr: false, format: 'pdf', customMb: CUSTOM_MB_DEFAULT };

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function loadExportOptions(storage: StorageLike | null): ExportOptions {
  try {
    const v = JSON.parse(storage?.getItem(EXPORT_KEY) ?? 'null') as (Partial<ExportOptions> & { compress?: boolean }) | null;
    // "Mniejszy plik" and the 1 MB "Małe" of earlier versions: "Do urzędu"
    const raw = v?.size as string | undefined;
    const size: ExportSize =
      raw && EXPORT_SIZES.includes(raw as ExportSize) ? (raw as ExportSize) : raw === 'small' || v?.compress === true ? 'office' : 'best';
    return { size, ocr: v?.ocr === true, format: v?.format === 'jpg' ? 'jpg' : 'pdf', customMb: clampMb(v?.customMb) };
  } catch {
    return { ...DEFAULT_EXPORT_OPTIONS };
  }
}

export function saveExportOptions(storage: StorageLike | null, o: ExportOptions): void {
  try {
    storage?.setItem(EXPORT_KEY, JSON.stringify(o));
  } catch {
    // private mode: the choice lasts for this visit only
  }
}
