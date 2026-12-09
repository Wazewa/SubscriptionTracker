import { useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';

type PasswordInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'id' | 'type'> & {
  id: string;
  wrapperClassName?: string;
  leadingIcon?: ReactNode;
  visibilityLabel?: string;
};

export default function PasswordInput({
  id, wrapperClassName = '', leadingIcon, visibilityLabel = 'пароль', className = '', disabled, ...inputProps
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={`relative ${wrapperClassName}`}>
      {leadingIcon}
      <input
        id={id}
        {...inputProps}
        disabled={disabled}
        type={visible ? 'text' : 'password'}
        className={`password-input min-w-0 ${className}`}
      />
      <button
        type="button"
        aria-label={`${visible ? 'Скрыть' : 'Показать'} ${visibilityLabel}`}
        aria-controls={id}
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible(current => !current)}
        className="absolute inset-y-0 right-2 my-auto flex h-7 w-7 items-center justify-center rounded-full text-[#285d25] enabled:hover:bg-[#f0f7ef] enabled:active:bg-[#e2f0e2] focus-visible:outline-2 focus-visible:outline-[#285d25] disabled:opacity-50"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visible && <path d="m3 3 18 18" />}
        </svg>
      </button>
    </div>
  );
}
