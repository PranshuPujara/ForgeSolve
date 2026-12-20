/* Tiny presentational helpers shared by the GFG components (inline styles + the ForgeSolve CSS variables only). */
import { Loader2 } from 'lucide-react';
import { LEVEL_META } from '../../utils/gfgFormat';

export const GFG = 'var(--green)';                 // GFG's accent everywhere in ForgeSolve (History uses the same)

export const Card = ({ children, style, accent, ...rest }) => (
  <div {...rest} style={{ background: 'var(--bg-card)', border: `1.5px solid ${accent || 'var(--b1)'}`, borderRadius: 14, overflow: 'hidden', ...style }}>{children}</div>
);

export const Label = ({ children, style, color }) => (
  <span className="lbl" style={{ color: color || undefined, ...style }}>{children}</span>
);

export const Chip = ({ children, color, filled, style, title, onClick, active, ...rest }) => {
  const c = color || 'var(--t2)';
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} title={title} aria-pressed={onClick ? !!active : undefined} {...rest}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: '100%', fontSize: 11, lineHeight: 1.2, fontFamily: 'var(--mono)', fontWeight: 600,
        padding: '4px 9px', borderRadius: 7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        background: filled || active ? `color-mix(in srgb, ${c} 14%, transparent)` : 'var(--bg-el)',
        border: `1px solid ${filled || active ? c : 'var(--b1)'}`, color: filled || active ? c : 'var(--t2)',
        cursor: onClick ? 'pointer' : 'default', transition: 'all .15s ease', ...style,
      }}>{children}</Tag>
  );
};

export const DiffBadge = ({ level, style }) => {
  const m = LEVEL_META[String(level || '').toLowerCase()];
  if (!m) return null;
  return <Chip color={m.color} filled style={{ flexShrink: 0, ...style }}>{m.label}</Chip>;
};

/** segmented meter: `value` of `steps` notches lit */
export const Notches = ({ value, steps = 5, color, label }) => (
  <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={steps - 1} aria-valuenow={value} style={{ display: 'flex', gap: 3 }}>
    {Array.from({ length: steps }, (_, i) => (
      <div key={i} style={{ flex: 1, height: 5, borderRadius: 3, background: i <= value ? color : 'var(--b2)', opacity: i <= value ? 1 : 0.55, transition: 'background .3s ease' }} />
    ))}
  </div>
);

export const Ring = ({ pct, size = 46, stroke = 4, color, children }) => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct || 0));
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }} role="img" aria-label={`${p}%`}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--b2)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} style={{ transition: 'stroke-dashoffset .6s cubic-bezier(.16,1,.3,1)' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--mono)', fontSize: size > 40 ? 12 : 10, fontWeight: 800, color: 'var(--t1)' }}>{children ?? `${Math.round(p)}`}</div>
    </div>
  );
};

export const Btn = ({ as: Tag = 'button', children, variant = 'ghost', icon: Icon, style, ...rest }) => {
  const primary = variant === 'primary';
  return (
    <Tag type={Tag === 'button' ? 'button' : undefined} {...rest} style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 38, padding: '8px 15px', borderRadius: 10, fontSize: 13, fontWeight: 700, fontFamily: 'var(--font)',
      cursor: rest.disabled ? 'not-allowed' : 'pointer', opacity: rest.disabled ? 0.5 : 1, transition: 'all .15s ease', textDecoration: 'none',
      background: primary ? GFG : 'var(--bg-el)', color: primary ? '#06140e' : 'var(--t1)', border: `1px solid ${primary ? GFG : 'var(--b2)'}`, ...style,
    }}>{Icon && <Icon size={14} strokeWidth={2.2} className={Icon === Loader2 ? 'anim-spin' : undefined} />}{children}</Tag>
  );
};

export const Note = ({ icon: Icon, tone = 'var(--t2)', children, style }) => (
  <div role="note" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '9px 12px', borderRadius: 10, fontSize: 12, lineHeight: 1.45, color: tone, background: `color-mix(in srgb, ${tone} 8%, transparent)`, border: `1px solid color-mix(in srgb, ${tone} 28%, transparent)`, ...style }}>
    {Icon && <Icon size={14} strokeWidth={2} style={{ marginTop: 1, flexShrink: 0 }} />}<div>{children}</div>
  </div>
);

export const SkeletonBlock = ({ h = 16, w = '100%', style }) => <div className="skel" style={{ height: h, width: w, borderRadius: 6, ...style }} />;
