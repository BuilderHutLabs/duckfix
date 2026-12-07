/**
 * "Z szablonu": ready Polish documents (upoważnienie, zgoda, oświadczenie…) where the person only
 * fills in fields. Each template turns the values into the parts of a page (who and where at the
 * top, the title, the paragraphs, the places to sign); the same parts draw the live preview and
 * become the text of the new PDF (editable afterwards in "Edytuj").
 *
 * The wording is general, not legal advice: everything stays editable.
 */

/** What is remembered between templates (only on the phone): the person's own data. */
export type MyKey = 'name' | 'id' | 'address' | 'city';

export interface TplField {
  key: string;
  label: string;
  placeholder?: string;
  /** May stay empty: a dotted line is left on the page to write by hand. */
  optional?: boolean;
  /** Ready answers under the arrow on the right of the field (and while typing). */
  suggestions?: string[];
  /** Filled in from (and saved to) the person's own data. */
  remember?: MyKey;
  multiline?: boolean;
  /** Starting value (today's date). */
  initial?: () => string;
}

/**
 * A piece of a paragraph: plain text, a field's value (shown highlighted in the preview), or the
 * words that go with an optional field: when that field is skipped ("Pomiń"), they leave the page
 * with it (no dots, no half sentence).
 */
export type Seg = string | { key: string } | { opt: string; segs: Seg[] };

/** The words `segs` belong to the optional field `key`: gone from the page when it is skipped. */
const opt = (key: string, ...segs: Seg[]): Seg => ({ opt: key, segs });

/** The value key that says a field is skipped. */
export const skipKey = (key: string) => `skip:${key}`;
export const isSkipped = (key: string, v: Values) => v[skipKey(key)] === '1';

export interface PageParts {
  /** Top left (sender: name, address). */
  from?: Seg[][];
  /** Top right: place and date. */
  where: Seg[];
  /** To whom (on the right, under the date). */
  to?: Seg[][];
  title: string;
  paragraphs: Seg[][];
  /** Places to sign: one on the right, or two (left and right). */
  sign: string[];
}

export interface Template {
  id: string;
  name: string;
  hint: string;
  /** Icon path (24×24, stroked) and its colour. */
  icon: string;
  color: string;
  fields: TplField[];
  parts(v: Values): PageParts;
}

export type Values = Record<string, string>;

/** Enough dots for a whole ID number or a name written by hand (about 4 cm at 12 pt). */
export const BLANK = '.'.repeat(44);
/** A shorter blank (a date, a number of days). */
export const SHORT_BLANK = '.'.repeat(22);

/** Today as people write it on a Polish document: 07.12.2026. */
export function todayPl(now = new Date()): string {
  return now.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const city: TplField = { key: 'city', label: 'Miejscowość', placeholder: 'np. Kraków', remember: 'city' };
const date: TplField = { key: 'date', label: 'Data', initial: todayPl };
const myName: TplField = { key: 'myName', label: 'Ja (imię i nazwisko)', remember: 'name' };
const myId: TplField = { key: 'myId', label: 'Mój numer dowodu', placeholder: 'np. ABC 123456', remember: 'id', optional: true };
const myAddress: TplField = {
  key: 'myAddress',
  label: 'Mój adres',
  placeholder: 'ulica, numer, kod, miejscowość',
  remember: 'address',
  optional: true,
};
const where: Seg[] = [{ key: 'city' }, ', dnia ', { key: 'date' }];

const IDS = 'M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM5 21v-1a7 7 0 0 1 14 0v1M17 11l2 2 4-4';

export const TEMPLATES: Template[] = [
  {
    id: 'upowaznienie',
    name: 'Upoważnienie',
    hint: 'Do odbioru przesyłki, dokumentów, auta…',
    icon: IDS,
    color: '#007aff',
    fields: [
      myName,
      myId,
      { key: 'other', label: 'Upoważniam (imię i nazwisko)', placeholder: 'np. Annę Nowak' },
      { key: 'otherId', label: 'Numer dowodu tej osoby', placeholder: 'Wpisz albo zostaw puste', optional: true },
      {
        key: 'purpose',
        label: 'Do czego',
        placeholder: 'np. odbioru przesyłki poleconej',
        suggestions: [
          'odbioru przesyłki poleconej',
          'odbioru paczki',
          'odbioru dokumentów w urzędzie',
          'odbioru dowodu osobistego',
          'odbioru prawa jazdy',
          'odbioru samochodu z serwisu',
          'odbioru wyników badań',
          'odbioru recepty',
          'odbioru dziecka z przedszkola',
          'odbioru dziecka ze szkoły',
          'złożenia wniosku w moim imieniu',
          'odbioru wynagrodzenia',
        ],
      },
      city,
      date,
    ],
    parts: () => ({
      where,
      title: 'UPOWAŻNIENIE',
      paragraphs: [
        [
          'Ja, niżej podpisany/a ',
          { key: 'myName' },
          opt('myId', ', legitymujący/a się dowodem osobistym nr ', { key: 'myId' }),
          ', upoważniam ',
          { key: 'other' },
          // the comma goes with the number: "upoważniam Annę Nowak do odbioru…" when it is skipped
          opt('otherId', ', legitymującą/ego się dowodem osobistym nr ', { key: 'otherId' }, ','),
          ' do ',
          { key: 'purpose' },
          ' w moim imieniu.',
        ],
      ],
      sign: ['podpis upoważniającego'],
    }),
  },
  {
    id: 'zgoda',
    name: 'Zgoda rodzica',
    hint: 'Wycieczka, zajęcia, wyjazd dziecka',
    icon: 'M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z',
    color: '#ff2d55',
    fields: [
      { ...myName, label: 'Rodzic / opiekun (imię i nazwisko)' },
      { key: 'child', label: 'Imię i nazwisko dziecka' },
      {
        key: 'what',
        label: 'Na co zgoda',
        placeholder: 'np. udział w wycieczce do Zakopanego',
        suggestions: [
          'udział w wycieczce szkolnej',
          'udział w zielonej szkole',
          'udział w zajęciach dodatkowych',
          'udział w zawodach sportowych',
          'wyjazd na obóz',
          'samodzielny powrót ze szkoły do domu',
          'wykorzystanie wizerunku dziecka na stronie szkoły',
        ],
      },
      { key: 'when', label: 'Kiedy', placeholder: 'np. 12.01.2027 albo od … do …', optional: true },
      { key: 'phone', label: 'Telefon do rodzica', optional: true },
      city,
      date,
    ],
    parts: () => ({
      where,
      title: 'ZGODA RODZICA',
      paragraphs: [
        ['Ja, niżej podpisany/a ', { key: 'myName' }, ', wyrażam zgodę na ', { key: 'what' }, ' mojego dziecka ', { key: 'child' }, '.'],
        [opt('when', 'Termin: ', { key: 'when' })],
        [opt('phone', 'Telefon kontaktowy: ', { key: 'phone' })],
      ],
      sign: ['podpis rodzica / opiekuna prawnego'],
    }),
  },
  {
    id: 'oswiadczenie',
    name: 'Oświadczenie',
    hint: 'Dowolne oświadczenie z podpisem',
    icon: 'M6 3h9l3 3v15H6zM9 13l2 2 4-4',
    color: '#34c759',
    fields: [
      myName,
      myAddress,
      {
        key: 'content',
        label: 'Oświadczam, że…',
        placeholder: 'np. wszystkie dane podane we wniosku są prawdziwe',
        multiline: true,
      },
      city,
      date,
    ],
    parts: () => ({
      from: [[{ key: 'myName' }], [opt('myAddress', { key: 'myAddress' })]],
      where,
      title: 'OŚWIADCZENIE',
      paragraphs: [['Ja, niżej podpisany/a ', { key: 'myName' }, ', oświadczam, że ', { key: 'content' }]],
      sign: ['czytelny podpis'],
    }),
  },
  {
    id: 'pelnomocnictwo',
    name: 'Pełnomocnictwo',
    hint: 'Do spraw w urzędzie, banku, na poczcie',
    icon: 'M4 7h16v13H4zM9 7V4h6v3M4 12h16',
    color: '#5856d6',
    fields: [
      myName,
      myAddress,
      myId,
      { key: 'other', label: 'Pełnomocnik (imię i nazwisko)', placeholder: 'np. Annie Nowak' },
      { key: 'otherId', label: 'Numer dowodu pełnomocnika', placeholder: 'Wpisz albo zostaw puste', optional: true },
      {
        key: 'scope',
        label: 'Do czego',
        placeholder: 'np. reprezentowania mnie w urzędzie gminy',
      },
      city,
      date,
    ],
    parts: () => ({
      where,
      title: 'PEŁNOMOCNICTWO',
      paragraphs: [
        [
          'Ja, niżej podpisany/a ',
          { key: 'myName' },
          opt('myAddress', ', zamieszkały/a: ', { key: 'myAddress' }),
          opt('myId', ', legitymujący/a się dowodem osobistym nr ', { key: 'myId' }),
          ', udzielam pełnomocnictwa ',
          { key: 'other' },
          opt('otherId', ', legitymującej/emu się dowodem osobistym nr ', { key: 'otherId' }, ','),
          ' do ',
          { key: 'scope' },
          '.',
        ],
        ['Pełnomocnictwo jest ważne do odwołania.'],
      ],
      sign: ['podpis mocodawcy'],
    }),
  },
  {
    id: 'urlop',
    name: 'Wniosek o urlop',
    hint: 'Daty, rodzaj urlopu, do przełożonego',
    icon: 'M4 6h16v14H4zM4 10h16M9 3v4M15 3v4',
    color: '#ff9500',
    fields: [
      myName,
      { key: 'job', label: 'Stanowisko', optional: true },
      { key: 'boss', label: 'Do kogo', placeholder: 'np. Pan Jan Nowak, Dyrektor', optional: true },
      {
        key: 'kind',
        label: 'Rodzaj urlopu',
        placeholder: 'np. wypoczynkowego',
        suggestions: ['wypoczynkowego', 'na żądanie', 'okolicznościowego', 'bezpłatnego', 'opiekuńczego'],
        initial: () => 'wypoczynkowego',
      },
      { key: 'from', label: 'Od', placeholder: 'np. 12.01.2027' },
      { key: 'to', label: 'Do', placeholder: 'np. 16.01.2027' },
      { key: 'days', label: 'Ile dni roboczych', optional: true },
      city,
      date,
    ],
    parts: () => ({
      from: [[{ key: 'myName' }], [opt('job', { key: 'job' })]],
      where,
      to: [[opt('boss', { key: 'boss' })]],
      title: 'WNIOSEK O URLOP',
      paragraphs: [
        [
          'Zwracam się z prośbą o udzielenie mi urlopu ',
          { key: 'kind' },
          ' w terminie od ',
          { key: 'from' },
          ' do ',
          { key: 'to' },
          opt('days', ' (', { key: 'days' }, ' dni roboczych)'),
          '.',
        ],
      ],
      sign: ['podpis pracownika'],
    }),
  },
  {
    id: 'wypowiedzenie',
    name: 'Wypowiedzenie umowy',
    hint: 'Internet, telefon, siłownia, najem',
    icon: 'M6 3h9l3 3v15H6zM9 12l6 6M15 12l-6 6',
    color: '#ff3b30',
    fields: [
      myName,
      myAddress,
      { key: 'company', label: 'Do kogo (firma i adres)', placeholder: 'np. Operator Sp. z o.o., ul. …', multiline: true },
      {
        key: 'contract',
        label: 'Jaka umowa',
        placeholder: 'np. o świadczenie usług telekomunikacyjnych',
      },
      { key: 'number', label: 'Numer umowy / klienta', optional: true },
      { key: 'signed', label: 'Data zawarcia umowy', optional: true },
      city,
      date,
    ],
    parts: () => ({
      from: [[{ key: 'myName' }], [opt('myAddress', { key: 'myAddress' })]],
      where,
      to: [[{ key: 'company' }]],
      title: 'WYPOWIEDZENIE UMOWY',
      paragraphs: [
        [
          'Niniejszym wypowiadam umowę ',
          { key: 'contract' },
          opt('number', ' nr ', { key: 'number' }),
          opt('signed', ', zawartą w dniu ', { key: 'signed' }),
          ', z zachowaniem okresu wypowiedzenia przewidzianego w umowie.',
        ],
        ['Proszę o pisemne potwierdzenie przyjęcia wypowiedzenia.'],
      ],
      sign: ['czytelny podpis'],
    }),
  },
  {
    id: 'odbior',
    name: 'Potwierdzenie odbioru',
    hint: 'Przekazania rzeczy albo dokumentów',
    icon: 'M3 7h13v10H3zM16 10h3l2 3v4h-5M7 20a2 2 0 1 0 0-.01M17 20a2 2 0 1 0 0-.01',
    color: '#30b0c7',
    fields: [
      { key: 'giver', label: 'Przekazuje (imię i nazwisko)' },
      { ...myName, label: 'Odbiera (imię i nazwisko)' },
      { key: 'items', label: 'Co (każda rzecz w nowej linii)', placeholder: 'np. klucze do mieszkania – 2 szt.', multiline: true },
      city,
      date,
    ],
    parts: () => ({
      where,
      title: 'POTWIERDZENIE ODBIORU',
      paragraphs: [
        ['Potwierdzam, że w dniu ', { key: 'date' }, ' odebrałem/am od ', { key: 'giver' }, ' następujące rzeczy:'],
        [{ key: 'items' }],
      ],
      sign: ['przekazujący', 'odbierający'],
    }),
  },
];

/** The value of a field as it goes on the page: what was typed, or a dotted line to write by hand. */
export function fieldText(key: string, v: Values): string {
  const val = (v[key] ?? '').trim();
  if (val) return val;
  return key === 'date' || key === 'days' || key === 'signed' ? SHORT_BLANK : BLANK;
}

/** The plain text of segments with the values put in. */
export function segText(segs: Seg[], v: Values): string {
  return segs
    .map((s) => (typeof s === 'string' ? s : 'opt' in s ? (isSkipped(s.opt, v) ? '' : segText(s.segs, v)) : fieldText(s.key, v)))
    .join('');
}
