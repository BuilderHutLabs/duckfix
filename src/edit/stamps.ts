import { strings } from '../ui/strings';

/** Ready-made office stamps ("Pieczątka"). */
export const STAMP_KINDS = ['certified', 'copy', 'paid', 'received', 'filed'] as const;
export type StampKind = (typeof STAMP_KINDS)[number];

export const STAMP_INKS = ['red', 'blue'] as const;
export type StampInk = (typeof STAMP_INKS)[number];

/** One line of a stamp: its text and its size relative to the stamp's main line (1). */
export interface StampLine {
  text: string;
  size: number;
  /** 'sign': dots with "podpis" under them; 'blank': the text, then a line to write on ("Nr sprawy: ____"). */
  kind?: 'sign' | 'blank';
  /** "Wpłynęło" is written from the left, as office stamps of that kind are; the others are centred. */
  align?: 'left';
}

/** Kinds that carry a date (it can be changed on a placed stamp). */
export const DATED: StampKind[] = ['certified', 'paid', 'received'];

/** "2026-11-22" (a date field's value) from a day, and back (local time). */
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function fromIsoDay(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

/** "22.11.2026" */
export function stampDate(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** What a stamp says, line by line, on the given day ("Wpłynęło": with its case number, if one was written). */
export function stampLines(kind: StampKind, day: Date = new Date(), caseNo?: string): StampLine[] {
  const date = stampDate(day);
  switch (kind) {
    case 'certified':
      return [
        ...strings.stampCertified.map((text) => ({ text, size: 0.52 })),
        { text: date, size: 0.4 },
        { text: strings.stampSignLine, size: 0.28, kind: 'sign' as const },
      ];
    case 'paid':
      return [
        { text: strings.stampPaid, size: 0.8 },
        { text: date, size: 0.42 },
      ];
    case 'received':
      return [
        { text: strings.stampReceived, size: 0.66, align: 'left' },
        { text: strings.stampOnDay(date), size: 0.4, align: 'left' },
        caseNo
          ? { text: strings.stampCaseNo(caseNo), size: 0.36, align: 'left' }
          : { text: strings.stampCaseNo(''), size: 0.36, align: 'left', kind: 'blank' },
      ];
    case 'copy':
      return [{ text: strings.stampCopy, size: 1 }];
    case 'filed':
      return [{ text: strings.stampFiled, size: 1 }];
  }
}
