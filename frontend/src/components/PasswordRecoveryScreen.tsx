import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import Logo from './Logo';
import mailIcon from '../assets/icons/mail.svg';
import lock1Icon from '../assets/icons/lock1.svg';
import lock2Icon from '../assets/icons/lock2.svg';
import { RECOVERY_INVALID_MESSAGE, RECOVERY_SENT_MESSAGE, RECOVERY_UNAVAILABLE_MESSAGE, validateRecoveryEmail, validateResetPassword, type ResetPasswordValues } from '../auth/recovery';
import './PasswordRecoveryScreen.css';

export type RecoveryStatus = 'checking' | 'check-error' | 'idle' | 'pending' | 'success' | 'error' | 'unavailable' | 'invalid' | 'expired' | 'used';
type Props = {
  kind: 'forgot' | 'reset';
  status: RecoveryStatus;
  errorMessage?: string;
  onRetryCheck?: () => void;
  onSubmit?: (values: { email: string } | ResetPasswordValues) => void;
};

function PasswordInput({ id, label, icon, placeholder, error, disabled, value, onChange, onBlur }: {
  id: keyof ResetPasswordValues; label: string; icon: string; placeholder: string;
  error?: string; disabled: boolean; value: string; onChange: (value: string) => void; onBlur: () => void;
}) {
  const [visible, setVisible] = useState(false);
  return <div className="recovery-field">
    <label htmlFor={id}>{label}</label>
    <div className="recovery-input" data-invalid={Boolean(error)}>
      <img src={icon} alt="" />
      <input id={id} name={id} type={visible ? 'text' : 'password'} required minLength={8} maxLength={72}
        autoComplete="new-password" placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)}
        onBlur={onBlur} disabled={disabled} aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`} />
      <button type="button" className="recovery-eye" disabled={disabled} aria-label={`${visible ? 'Скрыть' : 'Показать'} ${id === 'newPassword' ? 'новый пароль' : 'подтверждение пароля'}`}
        aria-pressed={visible} onClick={() => setVisible(value => !value)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
          {visible && <path d="m3 3 18 18" />}
        </svg>
      </button>
    </div>
    <span id={`${id}-hint`} className="sr-only">{id === 'newPassword' ? 'От 8 до 72 символов, не более 72 байт UTF-8.' : 'Повторите новый пароль без изменений.'}</span>
    {error && <p id={`${id}-error`} className="recovery-field-error">{error}</p>}
  </div>;
}

export default function PasswordRecoveryScreen({ kind, status, onSubmit, errorMessage, onRetryCheck }: Props) {
  const [email, setEmail] = useState('');
  const [passwords, setPasswords] = useState<ResetPasswordValues>({ newPassword: '', confirmNewPassword: '' });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const form = useRef<HTMLFormElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const pending = status === 'pending';
  const invalid = kind === 'reset' && ['invalid', 'expired', 'used'].includes(status);
  const success = status === 'success';
  const unavailable = status === 'unavailable' || !onSubmit;

  useEffect(() => {
    document.title = `${kind === 'forgot' ? 'Восстановление пароля' : 'Создание нового пароля'} — Трекер подписок`;
  }, [kind]);
  useEffect(() => {
    if (success) setPasswords({ newPassword: '', confirmNewPassword: '' });
    if (success || status === 'error') notice.current?.focus();
  }, [success, status]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || unavailable || success || invalid) return;
    const next: Record<string, string | undefined> = kind === 'forgot' ? { email: validateRecoveryEmail(email) } : validateResetPassword(passwords);
    const emailInput = form.current?.elements.namedItem('email') as HTMLInputElement | null;
    if (kind === 'forgot' && emailInput?.validity.typeMismatch) next.email = 'Введите корректный Email.';
    setErrors(next);
    const first = Object.keys(next).find(key => next[key as keyof typeof next]);
    if (first) { (form.current?.elements.namedItem(first) as HTMLInputElement | null)?.focus(); return; }
    onSubmit?.(kind === 'forgot' ? { email: email.trim() } : passwords);
  }

  function checkPassword(field: keyof ResetPasswordValues) {
    const next = validateResetPassword(passwords);
    setErrors(errors => ({ ...errors, [field]: next[field] }));
  }

  return <section className="recovery-card" aria-labelledby="recovery-title">
    <div className="recovery-logo"><Logo compact subtitle="Удобный способ управлять вашими подписками" /></div>
    {kind === 'reset' && (status === 'checking' || status === 'check-error') ? <>
      <h2 id="recovery-title">{status === 'checking' ? 'Проверяем ссылку' : 'Не удалось проверить ссылку'}</h2>
      {status === 'checking' ? <p role="status" className="recovery-description">Подождите, проверяем ссылку для восстановления пароля…</p> : <>
        <p role="alert" className="recovery-description">{errorMessage || 'Сервис временно недоступен. Попробуйте позже.'}</p>
        <button type="button" className="recovery-action" onClick={onRetryCheck} disabled={!onRetryCheck}>Повторить проверку</button>
      </>}
      <Link to="/login" className="recovery-back">Вернуться ко входу</Link>
    </> : invalid ? <>
      <div className="recovery-invalid-icon" aria-hidden="true">!</div>
      <h2 id="recovery-title" className="recovery-invalid-title">{RECOVERY_INVALID_MESSAGE}</h2>
      <p className="recovery-description">{status === 'used' ? 'Эта ссылка уже была использована. ' : status === 'expired' ? 'Срок действия ссылки истёк. ' : ''}Запросите новую ссылку для восстановления пароля на экране входа.</p>
      <Link to="/login" className="recovery-action">Вернуться ко входу</Link>
    </> : success ? <div ref={notice} tabIndex={-1} role="status" className="recovery-success">
      <div className="recovery-success-icon" aria-hidden="true">✓</div>
      <h2 id="recovery-title">{kind === 'forgot' ? 'Проверьте почту' : 'Пароль изменён'}</h2>
      <p>{kind === 'forgot' ? RECOVERY_SENT_MESSAGE : 'Теперь вы можете войти с новым паролем.'}</p>
      {kind === 'forgot' && <p className="recovery-description">Ссылка действует 30 минут и может быть использована один раз. Если письма нет, проверьте папку «Спам».</p>}
      <Link to="/login" className="recovery-back">Вернуться ко входу</Link>
    </div> : <>
      <h2 id="recovery-title">{kind === 'forgot' ? 'Восстановление пароля' : 'Создание нового пароля'}</h2>
      <p className="recovery-description">{kind === 'forgot' ? 'Укажите Email, связанный с вашим аккаунтом. Мы отправим ссылку для восстановления пароля' : 'Введите новый пароль для вашего аккаунта.'}</p>
      <form ref={form} onSubmit={submit} noValidate aria-busy={pending} className="recovery-form">
        {kind === 'forgot' ? <div className="recovery-field">
          <label htmlFor="recovery-email">Email</label>
          <div className="recovery-input" data-invalid={Boolean(errors.email)}>
            <img src={mailIcon} alt="" />
            <input id="recovery-email" name="email" type="email" required autoComplete="email" placeholder="Введите ваш email" value={email}
              onChange={event => { setEmail(event.target.value); setErrors({}); }} disabled={pending}
              onBlur={event => setErrors({ email: validateRecoveryEmail(email) || (event.currentTarget.validity.typeMismatch ? 'Введите корректный Email.' : undefined) })}
              aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'recovery-email-error' : undefined} />
          </div>
          {errors.email && <p id="recovery-email-error" className="recovery-field-error">{errors.email}</p>}
        </div> : <>
          <PasswordInput id="newPassword" label="Новый пароль" icon={lock1Icon} placeholder="Придумайте пароль" error={errors.newPassword} disabled={pending}
            value={passwords.newPassword} onChange={value => { setPasswords(values => ({ ...values, newPassword: value })); setErrors({}); }} onBlur={() => checkPassword('newPassword')} />
          <PasswordInput id="confirmNewPassword" label="Подтвердите новый пароль" icon={lock2Icon} placeholder="Повторите пароль" error={errors.confirmNewPassword} disabled={pending}
            value={passwords.confirmNewPassword} onChange={value => { setPasswords(values => ({ ...values, confirmNewPassword: value })); setErrors({}); }} onBlur={() => checkPassword('confirmNewPassword')} />
          <p className="recovery-password-hint">От 8 до 72 символов, не более 72 байт UTF-8.</p>
        </>}
        {status === 'error' && <div ref={notice} tabIndex={-1} role="alert" className="recovery-error">{errorMessage || (kind === 'forgot' ? 'Не удалось отправить ссылку. Попробуйте ещё раз.' : 'Не удалось сохранить пароль. Попробуйте ещё раз.')}</div>}
        {unavailable && <p id="recovery-unavailable" role="status" className="recovery-unavailable">{RECOVERY_UNAVAILABLE_MESSAGE}{kind === 'reset' && ' Проверка ссылки пока недоступна.'}</p>}
        <button type="submit" className="recovery-action" disabled={pending || unavailable} aria-describedby={unavailable ? 'recovery-unavailable' : undefined}>
          {pending ? kind === 'forgot' ? 'Отправляем…' : 'Сохраняем…' : kind === 'forgot' ? 'Отправить ссылку для восстановления' : 'Сохранить новый пароль'}
        </button>
        {pending && <p role="status" className="sr-only">{kind === 'forgot' ? 'Отправляем ссылку для восстановления' : 'Сохраняем новый пароль'}</p>}
      </form>
      <Link to="/login" className="recovery-back">Вернуться ко входу</Link>
    </>}
  </section>;
}
