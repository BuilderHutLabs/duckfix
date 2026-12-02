import { useAppStore } from './store';
import { strings } from './strings';

/** Bottom bar of the review screen: save (or share) normally, rotate / remove while selecting. */
export function ActionBar() {
  const s = useAppStore();

  // "Kolejność stron": the pages are moved by hand; one button ends it
  if (s.tool === 'reorder') {
    return (
      <footer className="action-bar">
        <button type="button" className="btn btn-primary" onClick={() => s.endTool()}>
          {strings.selectDone}
        </button>
      </footer>
    );
  }

  // "Usuń strony": only deleting here, never every page
  if (s.selecting && s.tool === 'delete') {
    const n = s.selection.size;
    const all = n > 0 && n >= s.doc.pages.length;
    return (
      <footer className="action-bar action-bar-select action-bar-delete">
        {all && <p className="action-bar-note">{strings.deleteKeepOne}</p>}
        <button type="button" className="btn" onClick={() => s.endTool()}>
          {strings.cancel}
        </button>
        <button type="button" className="btn btn-danger" disabled={n === 0 || all} onClick={() => s.remove(s.selection)}>
          {n ? strings.deleteCount(n) : strings.toolDelete}
        </button>
      </footer>
    );
  }

  if (s.selecting) {
    const n = s.selection.size;
    return (
      <footer className="action-bar action-bar-select">
        <button type="button" className="btn" disabled={n === 0} onClick={() => s.rotate(s.selection, 90)}>
          {strings.rotate}
        </button>
        <button type="button" className="btn" disabled={n === 0} onClick={() => s.openFilterSheet(s.selection)}>
          {strings.pageLook}
        </button>
        <button
          type="button"
          className="btn"
          aria-label={strings.saveSelected}
          disabled={n === 0}
          onClick={() => s.openSaveSheet(s.selection)}
        >
          {strings.saveShort}
        </button>
        <button type="button" className="btn btn-danger" disabled={n === 0} onClick={() => s.remove(s.selection)}>
          {strings.remove}
        </button>
      </footer>
    );
  }

  return (
    <footer className="action-bar">
      {s.exportReady ? (
        // separate tap: the share sheet needs a fresh user activation after a long export
        <button type="button" className="btn btn-primary" onClick={() => void s.shareExport()}>
          {s.exportSend ? strings.sendNow : strings.shareExport}
        </button>
      ) : s.busy === 'exporting' ? (
        <>
          <button type="button" className="btn btn-primary" disabled>
            {!s.exportProgress
              ? strings.saving
              : s.exportProgress.shrink
                ? strings.shrinkProgress(s.exportProgress.done, s.exportProgress.total)
                : s.exportProgress.ocr
                  ? strings.ocrProgress(s.exportProgress.done, s.exportProgress.total)
                  : strings.savingProgress(s.exportProgress.done, s.exportProgress.total)}
          </button>
          <button type="button" className="btn" onClick={() => s.cancelExport()}>
            {strings.cancel}
          </button>
        </>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={s.busy !== null || s.phase === 'analyzing' || s.doc.pages.length === 0}
          onClick={() => s.openSaveSheet()}
        >
          {strings.save}
        </button>
      )}
    </footer>
  );
}
