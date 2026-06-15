import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: {
    bg: 'var(--primary)',
    color: '#fff',
    hover: 'var(--primary-dark)',
    border: 'transparent'
  },
  secondary: {
    bg: '#fff',
    color: 'var(--text)',
    hover: '#f8fafc',
    border: 'var(--border-strong)'
  },
  danger: {
    bg: 'var(--danger)',
    color: '#fff',
    hover: '#b91c1c',
    border: 'transparent'
  },
  ghost: {
    bg: 'transparent',
    color: 'var(--text-secondary)',
    hover: 'var(--bg)',
    border: 'transparent'
  },
  success: {
    bg: 'var(--success)',
    color: '#fff',
    hover: '#15803d',
    border: 'transparent'
  }
};

const SIZES = {
  sm: { padding: '5px 10px', fontSize: '0.8rem', gap: 5, iconSize: 13 },
  md: { padding: '7px 14px', fontSize: '0.875rem', gap: 6, iconSize: 15 },
  lg: { padding: '10px 20px', fontSize: '1rem', gap: 8, iconSize: 17 }
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  loading = false,
  disabled = false,
  onClick,
  type = 'button',
  style = {},
  ...props
}) {
  const v = VARIANTS[variant] || VARIANTS.primary;
  const s = SIZES[size] || SIZES.md;

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: s.gap,
        padding: s.padding,
        fontSize: s.fontSize,
        fontWeight: 500,
        borderRadius: 6,
        border: `1px solid ${v.border}`,
        background: v.bg,
        color: v.color,
        cursor: disabled || loading ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.6 : 1,
        transition: 'background 0.15s, opacity 0.15s',
        outline: 'none',
        whiteSpace: 'nowrap',
        ...style
      }}
      onMouseEnter={e => { if (!disabled && !loading) e.currentTarget.style.background = v.hover; }}
      onMouseLeave={e => { e.currentTarget.style.background = v.bg; }}
      {...props}
    >
      {loading ? (
        <Loader2 size={s.iconSize} className="animate-spin" />
      ) : Icon ? (
        <Icon size={s.iconSize} />
      ) : null}
      {children}
    </button>
  );
}
