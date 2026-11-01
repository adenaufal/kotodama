import { ICONS, LOGO_BODY, type IconName } from './icons';

export type { IconName };

/** A Lucide icon from the prototype set: <Icon name="spark" />. Decorative unless `label` is given. */
export function Icon({ name, label, className, style }: { name: IconName; label?: string; className?: string; style?: React.CSSProperties }) {
  return (
    <svg
      className={className ? `i ${className}` : 'i'}
      viewBox="0 0 24 24"
      style={style}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  );
}

export function Logo({ className = 'logo' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 1024 1024" aria-hidden="true" dangerouslySetInnerHTML={{ __html: LOGO_BODY }} />;
}
