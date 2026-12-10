import { createAppStore } from '../../src/ui/store';
import type { Footer } from '../../src/model/document';
import { docWithFlags, fakeDeps, source } from './fixtures';

describe('Duplikuj keeps what belongs to the whole document', () => {
  it('the page numbers ("Strona 1 z 3") stay after a page is duplicated, and count the new page', () => {
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(3), [source]);
    const footer = { items: {}, font: 'sans', size: 2, color: 'gray', start: 1, skipFirst: false } as Footer;
    store.setFooter(footer);
    store.duplicate(['p2']);
    const doc = store.getState().doc;
    expect(doc.pages).toHaveLength(4);
    expect(doc.footer).toEqual(footer);
    store.undo();
    expect(store.getState().doc.footer).toEqual(footer);
    expect(store.getState().doc.pages).toHaveLength(3);
  });
});
