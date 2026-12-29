import { nextAction, noticeText } from './update-text';
import { useUpdate } from './use-update';

export function UpdateNotice({ onOpenSettings }: { onOpenSettings: () => void }) {
  const state = useUpdate()?.state;
  const text = state && noticeText(state);
  if (!text) return null;
  // A failure is explained in Settings, with the download link: the user decides there.
  const action = state.status === 'failed' ? undefined : nextAction(state);
  return (
    <button type="button" className="update-notice" onClick={() => (action ? void window.sandy.update[action]() : onOpenSettings())}>
      {text}
    </button>
  );
}
