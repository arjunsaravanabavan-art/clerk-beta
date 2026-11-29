import React from 'react';
import { Loader2 } from 'lucide-react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  busy?: boolean;
  label: string;
  size?: 'sm' | 'md';
  tone?: 'orange' | 'emerald';
  surface?: 'light' | 'dark';
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  busy = false,
  label,
  size = 'md',
  tone = 'orange',
  surface = 'light',
}) => {
  const isDisabled = disabled || busy;

  const trackSize = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
  const thumbSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const thumbTranslate =
    size === 'sm'
      ? checked
        ? 'translate-x-4'
        : 'translate-x-0.5'
      : checked
        ? 'translate-x-5'
        : 'translate-x-0.5';

  const onTrackClass =
    tone === 'emerald' ? 'bg-emerald-600' : 'bg-orange-600';
  const offTrackClass =
    surface === 'dark' ? 'bg-neutral-700' : 'bg-neutral-300';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={isDisabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex shrink-0 items-center rounded-full transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-1 ${trackSize} ${
        checked ? onTrackClass : offTrackClass
      } ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        className={`pointer-events-none inline-flex items-center justify-center rounded-full bg-white shadow-sm transform transition-transform duration-150 ${thumbSize} ${thumbTranslate}`}
      >
        {busy && <Loader2 className="w-2.5 h-2.5 animate-spin text-neutral-600" />}
      </span>
    </button>
  );
};
