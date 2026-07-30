import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { IconCheck, IconAlert } from './icons';

/** Joins class names, dropping falsy entries. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover',
  secondary: 'bg-surface-2 text-text hover:bg-border border border-border',
  ghost: 'text-muted hover:text-text hover:bg-surface-2',
  danger: 'bg-danger text-danger-fg hover:opacity-90',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-2.5 text-[13px] gap-1.5',
  md: 'h-10 px-3.5 text-sm gap-2',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center rounded-lg font-medium transition-colors',
        'disabled:opacity-45 disabled:pointer-events-none',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** Square icon-only button. `label` becomes both the tooltip and the a11y name. */
export function IconButton({
  label,
  active = false,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={props.onClick && active ? true : undefined}
      className={cx(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[18px] transition-colors',
        'disabled:opacity-40 disabled:pointer-events-none',
        active
          ? 'bg-accent text-accent-fg'
          : 'text-muted hover:bg-surface-2 hover:text-text',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/**
 * A large tappable choice with an icon, title and one line of explanation.
 * Pass `selected` to use it as a radio option rather than a plain button.
 */
export function ActionCard({
  icon,
  title,
  hint,
  onClick,
  disabled = false,
  selected,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  onClick: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  const isOption = selected !== undefined;
  return (
    <button
      type="button"
      role={isOption ? 'radio' : undefined}
      aria-checked={isOption ? selected : undefined}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'group flex w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left',
        'transition-colors hover:border-accent hover:bg-surface-2',
        'disabled:pointer-events-none disabled:opacity-45',
        selected ? 'border-accent ring-1 ring-accent' : 'border-border',
      )}
    >
      <span
        className={cx(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[18px] transition-colors',
          'group-hover:bg-accent group-hover:text-accent-fg',
          selected ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-accent',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-text">{title}</span>
        <span className="block truncate text-xs text-muted">{hint}</span>
      </span>
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  icon,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors',
        'hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-45',
      )}
    >
      {icon ? <span className="text-[17px] text-muted">{icon}</span> : null}
      <span className="flex-1 text-text">{label}</span>
      <span
        className={cx(
          'relative h-5 w-9 shrink-0 rounded-full transition-colors',
          checked ? 'bg-accent' : 'bg-border',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all',
            checked ? 'left-[18px]' : 'left-0.5',
          )}
        />
      </span>
    </button>
  );
}

/** Mutually exclusive options rendered as a segmented control. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      className={cx('inline-flex rounded-lg border border-border bg-surface-2 p-0.5', className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cx(
            'rounded-[6px] px-3 py-1.5 text-[13px] font-medium transition-colors',
            value === option.value
              ? 'bg-surface text-text shadow-sm'
              : 'text-muted hover:text-text',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  id,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  id?: string;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      className="h-9 rounded-lg border border-border bg-surface px-2.5 text-sm text-text"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  id,
  'aria-label': ariaLabel,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  id?: string;
  'aria-label'?: string;
}) {
  return (
    <input
      id={id}
      type="range"
      value={value}
      min={min}
      max={max}
      step={step}
      aria-label={ariaLabel}
      onChange={(event) => onChange(Number(event.target.value))}
      className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-border accent-[var(--ui-accent)]"
    />
  );
}

/** A labelled settings row: control on the right, optional hint underneath. */
export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border py-3.5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <label htmlFor={htmlFor} className="block text-sm font-medium text-text">
          {label}
        </label>
        {hint ? <p className="mt-1 max-w-prose text-xs leading-relaxed text-muted">{hint}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('rounded-xl border border-border bg-surface p-4', className)}>{children}</div>
  );
}

export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warning' | 'error';
  title?: string;
  children?: ReactNode;
}) {
  const tones = {
    info: 'border-border bg-surface-2 text-muted',
    warning: 'border-amber-500/40 bg-amber-500/10 text-text',
    error: 'border-danger/40 bg-danger/10 text-text',
  } as const;

  return (
    <div className={cx('flex gap-2.5 rounded-lg border p-3 text-xs leading-relaxed', tones[tone])}>
      {tone !== 'info' ? (
        <IconAlert className="mt-px shrink-0 text-[15px] text-danger" />
      ) : null}
      <div className="min-w-0">
        {title ? <p className="font-medium text-text">{title}</p> : null}
        {children}
      </div>
    </div>
  );
}

/** Transient confirmation, e.g. "Copied to clipboard". Auto-hides. */
export function Toast({ message, tone = 'success' }: { message: string; tone?: 'success' | 'error' }) {
  return (
    <div
      role="status"
      className={cx(
        'pointer-events-none fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2',
        'rounded-full px-4 py-2 text-sm font-medium shadow-panel',
        tone === 'success' ? 'bg-text text-bg' : 'bg-danger text-danger-fg',
      )}
    >
      {tone === 'success' ? <IconCheck className="text-base" /> : <IconAlert className="text-base" />}
      {message}
    </div>
  );
}

/** Drives a `Toast`: call `show(message)` and it clears itself. */
export function useToast(timeoutMs = 2200) {
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), timeoutMs);
    return () => clearTimeout(timer);
  }, [toast, timeoutMs]);

  return {
    toast,
    show: (message: string, tone: 'success' | 'error' = 'success') => setToast({ message, tone }),
  };
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        'inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
      aria-hidden
    />
  );
}
