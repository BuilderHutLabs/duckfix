import { useRef } from 'react';
import { ActionBar } from './ActionBar';
import { QuickActions } from './QuickActions';
import { DocLine } from './ReviewGrid';
import { FILE_ACCEPT } from './Home';
import { IconBlankPage } from './InsertSheet';
import { IconCamera, IconFileAdd } from './icons';
import { isSinglePhoto, openCamera } from './camera';
import { useAppStore } from './store';
import { strings } from './strings';

/**
 * Beside the pages in a wide window: what stands at the bottom and among the pages on a phone, in one
 * place: the document's name, saving, what to do with the pages, adding more.
 */
export function SidePanel() {
  const s = useAppStore();
  const plain = !s.selecting && !s.rotating && s.tool === null && s.doc.pages.length > 0;
  return (
    <aside className="side-panel">
      {plain && <DocLine />}
      <ActionBar />
      <QuickActions side />
      {plain && s.busy !== 'exporting' && !s.exportReady && <AddPages />}
    </aside>
  );
}

/** "Dodaj": files, a photo or a blank page after the last page. */
function AddPages() {
  const s = useAppStore();
  const input = useRef<HTMLInputElement>(null);
  const end = s.doc.pages.length;
  return (
    <div className="side-add">
      <h2 className="side-head">{strings.sideAdd}</h2>
      <button type="button" className="quick-item" disabled={s.busy === 'opening'} onClick={() => input.current?.click()}>
        <IconFileAdd size={19} />
        <span>{s.busy === 'opening' ? strings.opening : strings.addAtEnd}</span>
      </button>
      {/* off while opening or saving: a page added then would be dropped */}
      <button type="button" className="quick-item" disabled={s.busy !== null} onClick={() => openCamera()}>
        <IconCamera size={19} />
        <span>{strings.takePhoto}</span>
      </button>
      <button type="button" className="quick-item" disabled={s.busy !== null} onClick={() => void s.insertBlank(end)}>
        <IconBlankPage size={19} />
        <span>{strings.blankPage}</span>
      </button>
      <input
        ref={input}
        className="visually-hidden"
        type="file"
        multiple
        accept={FILE_ACCEPT}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (isSinglePhoto(files)) s.setScanPhoto(files[0], end);
          else void s.insertAt(end, files);
        }}
      />
    </div>
  );
}
