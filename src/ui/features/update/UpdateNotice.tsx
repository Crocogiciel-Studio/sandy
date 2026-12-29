import { noticeText } from './update-text';
import { useUpdate } from './use-update';

export function UpdateNotice({ onOpenSettings }: { onOpenSettings: () => void }) {
  const update = useUpdate();
  const text = update && noticeText(update.state);
  if (!text) return null;
  return (
    <button type="button" className="update-notice" onClick={onOpenSettings}>
      {text}
    </button>
  );
}
