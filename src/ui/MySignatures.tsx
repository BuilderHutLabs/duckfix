import { useState } from 'react';
import { loadSignWithDate, loadSignatures, removeSignature, saveSignWithDate, type SignatureKind } from '../signature/storage';
import { todayText } from '../edit/text';
import { currentLanguage } from '../i18n';
import { SignaturePicker } from './SignaturePicker';
import { SignatureSheet } from './SignatureSheet';
import { strings } from './strings';
import { loadMyData, setMyData } from './TemplateSheet';

const saved = () => loadSignatures().filter((s) => s.kind !== 'stamp'); // own stamps are under "Moje pieczątki"

/**
 * "Moje podpisy" from the ⋯ menu: the signatures and initials kept on this phone, to add, remove and
 * set "Dodaj miejscowość i datę" (they are put on a page from Edytuj → Podpisz). None yet: the
 * drawing of the first one opens at once.
 */
export function MySignatures({ onClose }: { onClose(): void }) {
  const [items, setItems] = useState(saved);
  const [drawing, setDrawing] = useState<SignatureKind | null>(() => (items.length ? null : 'signature'));
  const [withDate, setWithDate] = useState(loadSignWithDate);
  const [city, setCity] = useState(() => loadMyData().city ?? '');

  if (drawing)
    return (
      <SignatureSheet
        kind={drawing}
        onClose={() => (items.length ? setDrawing(null) : onClose())}
        onSaved={() => {
          setItems(saved());
          setDrawing(null);
        }}
      />
    );
  return (
    <SignaturePicker
      items={items}
      onNew={setDrawing}
      onRemove={(id) => {
        removeSignature(id);
        setItems(saved());
      }}
      onClose={onClose}
      withDate={withDate}
      dateLine={strings.quickPlaceLine(city.trim(), todayText(currentLanguage()))}
      city={city}
      onWithDate={(on) => {
        setWithDate(on);
        saveSignWithDate(on);
      }}
      onCity={(c) => {
        setCity(c);
        setMyData({ city: c.trim() });
      }}
    />
  );
}
