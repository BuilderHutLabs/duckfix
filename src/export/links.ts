import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFString, PDFHexString, type PDFObject } from 'pdf-lib';

/**
 * Links inside a document and its bookmarks, kept through saving. Saving copies pages into a new
 * file: a link's target page would come along as a hidden copy (the link then leads nowhere) and
 * bookmarks, which belong to the document, would be lost. So before the pages are copied, each
 * link's target is written down as a page number (and the link no longer drags its page along);
 * after, links point to the saved pages again, and the bookmarks are made anew.
 */

const MARK = PDFName.of('DuckFixDest');

/** Target of a destination as (page number in its file, the rest of the destination: /XYZ 0 792 null…). */
type Target = { index: number; rest: PDFObject[] };

function nameTreeLookup(node: PDFDict | undefined, key: string, depth = 0): PDFObject | undefined {
  if (!node || depth > 20) return undefined;
  const names = node.lookupMaybe(PDFName.of('Names'), PDFArray);
  if (names) {
    for (let i = 0; i + 1 < names.size(); i += 2) {
      const k = names.lookup(i);
      if ((k instanceof PDFString || k instanceof PDFHexString) && k.decodeText() === key) return names.lookup(i + 1);
    }
  }
  const kids = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
  for (let i = 0; i < (kids?.size() ?? 0); i++) {
    const hit = nameTreeLookup(kids!.lookupMaybe(i, PDFDict), key, depth + 1);
    if (hit) return hit;
  }
  return undefined;
}

/** A destination as an array: given as one, or by name (the catalog's /Dests or its /Names tree). */
function destArray(doc: PDFDocument, dest: PDFObject | undefined): PDFArray | undefined {
  if (dest instanceof PDFRef) dest = doc.context.lookup(dest);
  if (dest instanceof PDFArray) return dest;
  let name: string | undefined;
  if (dest instanceof PDFName) name = dest.decodeText();
  else if (dest instanceof PDFString || dest instanceof PDFHexString) name = dest.decodeText();
  if (name === undefined) return undefined;
  const dests = doc.catalog.lookupMaybe(PDFName.of('Dests'), PDFDict);
  let found: PDFObject | undefined = dests?.lookup(PDFName.of(name));
  if (!found) {
    const tree = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict)?.lookupMaybe(PDFName.of('Dests'), PDFDict);
    found = nameTreeLookup(tree, name);
  }
  if (found instanceof PDFDict) found = found.lookup(PDFName.of('D'));
  if (found instanceof PDFRef) found = doc.context.lookup(found);
  return found instanceof PDFArray ? found : undefined;
}

function targetOf(doc: PDFDocument, pageRefs: string[], dest: PDFObject | undefined): Target | null {
  const arr = destArray(doc, dest);
  const page = arr?.get(0);
  if (!arr || !(page instanceof PDFRef)) return null;
  const index = pageRefs.indexOf(page.toString());
  if (index < 0) return null;
  const rest: PDFObject[] = [];
  for (let i = 1; i < arr.size(); i++) rest.push(arr.get(i));
  return { index, rest };
}

/** The destination of a link or bookmark: /Dest, or a /GoTo action's /D. */
function destOf(dict: PDFDict): PDFObject | undefined {
  const d = dict.get(PDFName.of('Dest'));
  if (d) return d;
  const action = dict.lookupMaybe(PDFName.of('A'), PDFDict);
  return action?.lookup(PDFName.of('S')) === PDFName.of('GoTo') ? action.get(PDFName.of('D')) : undefined;
}

/** Before copying pages out of `doc`: each internal link remembers its target as a page number. */
export function markLinks(doc: PDFDocument): void {
  const pages = doc.getPages();
  const refs = pages.map((p) => p.ref.toString());
  for (const page of pages) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    for (let i = 0; i < (annots?.size() ?? 0); i++) {
      const a = annots!.lookupMaybe(i, PDFDict);
      if (!a || a.lookup(PDFName.of('Subtype')) !== PDFName.of('Link')) continue;
      const dest = destOf(a);
      if (dest === undefined) continue; // a web link: copied as it is
      const t = targetOf(doc, refs, dest);
      a.delete(PDFName.of('Dest'));
      a.delete(PDFName.of('A'));
      a.set(MARK, doc.context.obj([t ? t.index : -1, ...(t?.rest ?? [])]));
    }
  }
}

/** Where each page of each file went in the saved file: `${fileId}:${pageIndex}` → its page. */
export type PageMap = Map<string, PDFRef>;

/** After copying: links lead to the saved pages; a link to a page left out is removed. */
export function fixLinks(out: PDFDocument, fileOf: Map<string, string>, pageMap: PageMap): void {
  for (const page of out.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) continue;
    const fileId = fileOf.get(page.ref.toString());
    for (let i = annots.size() - 1; i >= 0; i--) {
      const a = annots.lookupMaybe(i, PDFDict);
      const mark = a?.lookupMaybe(MARK, PDFArray);
      if (!a || !mark) continue;
      a.delete(MARK);
      const index = (mark.get(0) as { asNumber?: () => number }).asNumber?.() ?? -1;
      const target = fileId !== undefined && index >= 0 ? pageMap.get(`${fileId}:${index}`) : undefined;
      if (!target) {
        annots.remove(i); // it would lead to another page (or nowhere)
        continue;
      }
      const rest: PDFObject[] = [];
      for (let k = 1; k < mark.size(); k++) rest.push(mark.get(k));
      a.set(PDFName.of('Dest'), out.context.obj([target, ...(rest.length ? rest : [PDFName.of('Fit')])]));
    }
  }
}

interface Item {
  title: PDFObject;
  target: PDFRef;
  rest: PDFObject[];
  kids: Item[];
}

/** One file's bookmarks whose pages were saved (with their children). */
function readOutline(src: PDFDocument, fileId: string, pageMap: PageMap): Item[] {
  const refs = src.getPages().map((p) => p.ref.toString());
  const walk = (first: PDFDict | undefined, depth: number): Item[] => {
    const items: Item[] = [];
    const seen = new Set<PDFDict>();
    for (let node = first; node && !seen.has(node) && depth < 32; node = node.lookupMaybe(PDFName.of('Next'), PDFDict)) {
      seen.add(node);
      const kids = walk(node.lookupMaybe(PDFName.of('First'), PDFDict), depth + 1);
      const t = targetOf(src, refs, destOf(node));
      const target = t ? pageMap.get(`${fileId}:${t.index}`) : undefined;
      const title = node.get(PDFName.of('Title'));
      if (target && title) items.push({ title, target, rest: t!.rest, kids });
      else items.push(...kids); // its page was left out: its children move up
    }
    return items;
  };
  return walk(src.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict)?.lookupMaybe(PDFName.of('First'), PDFDict), 0);
}

/** The saved file's bookmarks: those of each file, in the order the files come, leading to the saved pages. */
export function copyOutlines(out: PDFDocument, files: Array<{ fileId: string; src: PDFDocument }>, pageMap: PageMap): void {
  const items = files.flatMap(({ fileId, src }) => readOutline(src, fileId, pageMap));
  if (!items.length) return;
  const ctx = out.context;
  const root = ctx.nextRef();
  const build = (list: Item[], parent: PDFRef): { first: PDFRef; last: PDFRef; count: number } => {
    const refs = list.map(() => ctx.nextRef());
    let count = 0;
    list.forEach((it, i) => {
      const d = ctx.obj({}) as PDFDict;
      d.set(PDFName.of('Title'), it.title instanceof PDFString || it.title instanceof PDFHexString ? it.title : PDFHexString.fromText('…'));
      d.set(PDFName.of('Parent'), parent);
      if (i > 0) d.set(PDFName.of('Prev'), refs[i - 1]);
      if (i < list.length - 1) d.set(PDFName.of('Next'), refs[i + 1]);
      d.set(PDFName.of('Dest'), ctx.obj([it.target, ...(it.rest.length ? it.rest : [PDFName.of('Fit')])]));
      if (it.kids.length) {
        const sub = build(it.kids, refs[i]);
        d.set(PDFName.of('First'), sub.first);
        d.set(PDFName.of('Last'), sub.last);
        d.set(PDFName.of('Count'), ctx.obj(-sub.count)); // children folded, as most viewers start
      }
      ctx.assign(refs[i], d);
      count += 1;
    });
    return { first: refs[0], last: refs[refs.length - 1], count };
  };
  const top = build(items, root);
  ctx.assign(root, ctx.obj({ Type: 'Outlines', First: top.first, Last: top.last, Count: top.count }));
  out.catalog.set(PDFName.of('Outlines'), root);
}
