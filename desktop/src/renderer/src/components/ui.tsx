// Small building blocks that wrap the prototype's CSS classes (styles/app.css).
// Screens can also write the class names directly; these exist where markup
// repeats or needs behaviour (range fill, avatar fallback, segmented state).

import { useState, type ReactNode } from 'react';
import { avatarClass, initial } from '@shared/format';
import type { Author, XAccount } from '@shared/types';
import { Icon, type IconName } from './Icon';

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

type AvatarSize = 'xs' | 's' | 'm' | 'l' | undefined;

/** X avatar with a letter fallback. `me` draws the user's ink avatar. */
export function Avatar({ who, size, me }: { who?: Pick<Author, 'name' | 'handle' | 'avatar'> | XAccount; size?: AvatarSize; me?: boolean }) {
  const [broken, setBroken] = useState(false);
  const cls = ['av', size, me ? 'me' : avatarClass(who?.handle)].filter(Boolean).join(' ');
  const src = who?.avatar && !broken ? biggerAvatar(who.avatar, size) : undefined;
  return (
    <span className={cls} aria-hidden="true">
      {src ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} draggable={false} /> : initial(who?.name || who?.handle)}
    </span>
  );
}

/** X serves 48px "_normal" avatars; the large sizes ask for the 96px "_x96" file instead. */
function biggerAvatar(url: string, size: AvatarSize): string {
  if (size === 'l' || size === 'm') return url.replace(/_normal(\.\w+)$/, '_x96$1');
  return url;
}

export function Seg<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} disabled={o.disabled} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (on: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
      {label ? <span>{label}</span> : null}
    </label>
  );
}

export function Check({ checked, onChange, children, disabled, note }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode; disabled?: boolean; note?: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="box">
        <Icon name="check" />
      </span>
      <span>
        {children}
        {note ? <small>{note}</small> : null}
      </span>
    </label>
  );
}

/** 0–100 slider with the ink fill from the prototype. */
export function Range({ value, onChange, label, min = 0, max = 100 }: { value: number; onChange: (v: number) => void; label: string; min?: number; max?: number }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      className="range"
      type="range"
      min={min}
      max={max}
      value={value}
      aria-label={label}
      style={{ '--v': `${pct}%` } as React.CSSProperties}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function Chip({ children, onRemove, removeLabel }: { children: ReactNode; onRemove?: () => void; removeLabel?: string }) {
  return (
    <span className="chip">
      {children}
      {onRemove ? (
        <button type="button" className="x" aria-label={removeLabel ?? 'Remove'} onClick={onRemove}>
          <Icon name="x" />
        </button>
      ) : null}
    </span>
  );
}

/** Chips with an inline "Add" field. */
export function ChipInput({ values, onChange, addLabel, placeholder }: { values: string[]; onChange: (v: string[]) => void; addLabel: string; placeholder?: string }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const commit = () => {
    const v = text.trim();
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...values, v]);
    setText('');
    setAdding(false);
  };
  return (
    <div className="chips">
      {values.map((v) => (
        <Chip key={v} onRemove={() => onChange(values.filter((x) => x !== v))} removeLabel={`Remove ${v}`}>
          {v}
        </Chip>
      ))}
      {adding ? (
        <input
          className="chip-in"
          autoFocus
          value={text}
          placeholder={placeholder}
          aria-label={addLabel}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setText('');
              setAdding(false);
            }
          }}
        />
      ) : (
        <button type="button" className="chip add" onClick={() => setAdding(true)}>
          <Icon name="plus" />
          {addLabel}
        </button>
      )}
    </div>
  );
}

export function Banner({ kind, icon, children, action }: { kind?: 'warn' | 'err' | 'ok'; icon: IconName; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={kind ? `banner ${kind}` : 'banner'} role={kind === 'err' || kind === 'warn' ? 'alert' : 'status'}>
      <Icon name={icon} />
      <span>{children}</span>
      {action}
    </div>
  );
}

export function Empty({ icon, title, children, actions }: { icon: IconName; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="empty">
      <span className="glyph">
        <Icon name={icon} />
      </span>
      <h3>{title}</h3>
      {children}
      {actions ? <div className="acts">{actions}</div> : null}
    </div>
  );
}

export function Spinner({ style }: { style?: React.CSSProperties }) {
  return <span className="spin" aria-hidden="true" style={style} />;
}
