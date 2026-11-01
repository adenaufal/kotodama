// Pieces every Settings section uses.

import type { SettingsPatch } from '@shared/ipc';
import { reportError, updateSettings } from '@/lib/store';

/** Settings save as they change; a failed save says so in a toast. */
export function save(patch: SettingsPatch): void {
  updateSettings(patch).catch((error) => reportError(error, "Couldn't save that setting."));
}

/**
 * A row's switch, named by the row title (#id) and described by its line (#id-d),
 * the way settings.html marks them up. ui.tsx's Switch takes a visible label instead.
 */
export function RowSwitch({ id, checked, disabled, onChange }: { id: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} aria-labelledby={id} aria-describedby={`${id}-d`} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
    </label>
  );
}
