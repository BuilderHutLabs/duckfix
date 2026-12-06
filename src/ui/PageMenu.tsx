import { HoldMenu } from './HoldMenu';
import { IconDuplicate, IconLook, IconRotate, IconTrash } from './icons';
import { strings } from './strings';

/**
 * The menu of a page held a moment (or clicked with the right button): the screen behind blurs,
 * the page comes up a little bigger, and its actions show beside it.
 */
export function PageMenu({
  rect,
  src,
  canRemove,
  onRotate,
  onDuplicate,
  onLook,
  onRemove,
  onClose,
}: {
  /** Where the page's thumbnail is on the screen. */
  rect: DOMRect;
  /** Its picture (empty while it is still being made). */
  src: string | null;
  canRemove: boolean;
  onRotate(): void;
  onDuplicate(): void;
  onLook(): void;
  onRemove(): void;
  onClose(): void;
}) {
  return (
    <HoldMenu
      rect={rect}
      preview={src && <img src={src} alt="" />}
      label={strings.pageMenu}
      onClose={onClose}
      items={[
        { label: strings.rotate, icon: <IconRotate size={20} />, run: onRotate },
        { label: strings.duplicate, icon: <IconDuplicate size={20} />, run: onDuplicate },
        { label: strings.pageLook, icon: <IconLook size={20} />, run: onLook },
        { label: strings.remove, icon: <IconTrash size={20} />, run: onRemove, danger: true, disabled: !canRemove },
      ]}
    />
  );
}
