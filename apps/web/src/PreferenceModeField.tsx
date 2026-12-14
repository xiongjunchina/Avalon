import type { Settings } from '@avalon/contracts';
import { preferenceModeInfo, preferenceModeOptions } from '../../../packages/contracts/src/preference-mode.js';

export function PreferenceModeField({settings,onChange,id,compact}:{
  settings:Settings; onChange:(patch:Partial<Settings>)=>void; id:string; compact?:boolean;
}) {
  if (!settings.brawlModeEnabled || !settings.rolePreferenceEnabled) return null;
  const mode = settings.preferenceMode ?? 'friends';
  return <>
    <div className={compact?'setup-c-select':undefined}>
      <label htmlFor={id}>选角方式</label>
      <span className={compact?'setup-c-select-field':undefined}>
        <select id={id} value={mode} aria-describedby={id+'-detail'}
          onChange={e=>onChange({preferenceMode:e.target.value as Settings['preferenceMode']})}>
          {preferenceModeOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </span>
    </div>
    <p id={id+'-detail'} className={compact?'setup-c-rule-note':'hint'}>{preferenceModeInfo(mode).detail}</p>
  </>;
}
