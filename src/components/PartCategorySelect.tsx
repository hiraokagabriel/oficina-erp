import React, { useState, useRef, useEffect } from 'react';
import { PartCategory, PART_CATEGORY_META } from '../types';

interface PartCategorySelectProps {
  value: PartCategory | '';
  onChange: (val: PartCategory | '') => void;
  placeholder?: string;
  style?: React.CSSProperties;
  /** Nome acessível do botão (sem ele, vale o texto visível). */
  ariaLabel?: string;
}

export const PartCategorySelect: React.FC<PartCategorySelectProps> = ({
  value,
  onChange,
  placeholder = 'Categoria...',
  style,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Esc fecha só a lista: capture + preventDefault para o guard da janela (decideEscape) ignorar.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown, true);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  const selected = value ? PART_CATEGORY_META[value as PartCategory] : null;

  return (
    <div ref={ref} style={{ position: 'relative', ...style }}>
      {/* Trigger button */}
      <button
        type="button"
        className="pcs-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%',
          height: '100%',
          padding: '7px 10px',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--border-control)',
          borderLeft: `3px solid ${
            selected ? selected.color : 'var(--border-control)'
          }`,
          background: selected ? `${selected.color}12` : 'var(--bg-elevated)',
          color: 'var(--text)',
          fontSize: 'var(--fs-sm)',
          fontWeight: selected ? 600 : 400,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          transition: 'all var(--transition-fast)',
          boxShadow: 'var(--shadow-sm)',
          whiteSpace: 'nowrap',
          minHeight: 'var(--control-h-min)',
        }}
      >
        {selected && (
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: selected.color,
              flexShrink: 0,
            }}
          />
        )}
        <span
          style={{
            flex: 1,
            textAlign: 'left',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {selected ? selected.label : placeholder}
        </span>
        <span
          style={{
            fontSize: 'var(--fs-xs)',
            opacity: 0.8,
            flexShrink: 0,
            display: 'inline-block',
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform var(--transition-fast)',
          }}
        >
          ▼
        </span>
      </button>

      {/*
       * Floating dropdown panel.
       * Background, border e shadow vivem em .pcs-dropdown (styles-part-categories.css)
       * para que o tema Ultraviolet Dawn possa sobrescrever sem tocar no JS.
       * fix #44
       */}
      {open && (
        <div
          className="pcs-dropdown"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 9999,
            minWidth: '160px',
            width: '100%',
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
            borderRadius: 'var(--radius-lg)',
            overflow: 'hidden',
            animation: 'scaleUp 120ms cubic-bezier(0.175, 0.885, 0.32, 1.275)',
            transformOrigin: 'top center',
          }}
        >
          {/* Linha de brilho no topo — cor também via CSS (.pcs-shimmer) */}
          <div className="pcs-shimmer" style={{ height: 1, flexShrink: 0 }} />

          {/* Clear / sem categoria */}
          <DropdownOption
            isActive={value === ''}
            color="var(--text-muted)"
            label="— Sem categoria"
            onClick={() => { onChange(''); setOpen(false); }}
            hasBorderBottom
          />

          {/* Category options */}
          {(Object.keys(PART_CATEGORY_META) as PartCategory[]).map(cat => (
            <DropdownOption
              key={cat}
              isActive={value === cat}
              color={PART_CATEGORY_META[cat].color}
              label={PART_CATEGORY_META[cat].label}
              showDot
              onClick={() => { onChange(cat); setOpen(false); }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/* ---- Sub-componente interno de opção ---- */

interface DropdownOptionProps {
  isActive: boolean;
  color: string;
  label: string;
  onClick: () => void;
  showDot?: boolean;
  hasBorderBottom?: boolean;
}

const DropdownOption: React.FC<DropdownOptionProps> = ({
  isActive,
  color,
  label,
  onClick,
  showDot,
  hasBorderBottom,
}) => {
  const [hovered, setHovered] = useState(false);

  const highlighted = hovered || isActive;

  const bg = highlighted
    ? showDot
      ? `${color}1a`
      : 'var(--pcs-hover-bg, rgba(168, 85, 247, 0.12))'
    : 'transparent';

  const textColor = highlighted
    ? showDot
      ? color
      : 'var(--color-primary-400, var(--primary, #6C8EEF))'
    : 'var(--text-secondary, var(--text-muted))';

  const borderLeftColor =
    showDot && highlighted ? color : 'transparent';

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        padding: '7px 12px',
        minHeight: 'var(--control-h-min)',
        boxSizing: 'border-box',
        cursor: 'pointer',
        fontSize: 'var(--fs-xs)',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        borderLeft: `3px solid ${borderLeftColor}`,
        /* Divisor usa variável CSS para o tema claro poder sobrescrever (fix #44) */
        borderBottom: hasBorderBottom
          ? '1px solid var(--pcs-divider, rgba(148, 163, 184, 0.1))'
          : undefined,
        background: bg,
        color: textColor,
        fontWeight: isActive ? 600 : 400,
        transition: 'all var(--transition-fast)',
      }}
    >
      {showDot && (
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: color,
            flexShrink: 0,
          }}
        />
      )}
      <span style={{ flex: 1 }}>{label}</span>
      {isActive && (
        <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>✓</span>
      )}
    </div>
  );
};
