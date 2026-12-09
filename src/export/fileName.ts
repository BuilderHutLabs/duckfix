import { DICTS, strings } from '../i18n';

/*
 * The parts of saving a PDF the app needs before it saves anything (the name in the save sheet, the
 * error of a locked file), apart from exportPdf.ts so the start screen does not load pdf-lib (about
 * 300 kB) until a PDF is made.
 */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The "(poprawiony)" suffix of any language, plus " (1)" that Android may add. */
const ANY_SUFFIX = new RegExp(
  `(${Object.values(DICTS)
    .map((d) => escapeRe(d.exportSuffix))
    .join('|')})( \\(\\d+\\))?$`,
);

export function exportFileName(original: string, suffix: string = strings.exportSuffix): string {
  // a corrected file opened again keeps one suffix
  const base = original.replace(/\.[^./\\]*$/, '').replace(ANY_SUFFIX, '');
  return `${base}${suffix}.pdf`;
}

/** A source PDF that cannot be read without its password. */
export class LockedPdfError extends Error {
  constructor(readonly fileName: string) {
    super(`${fileName}: locked`);
    this.name = 'LockedPdfError';
  }
}
