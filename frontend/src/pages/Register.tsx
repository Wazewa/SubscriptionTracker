import Logo from "../components/Logo";
import { useRef, useState, type FormEvent } from 'react';
import { createAuthApi } from '../auth/api';
import { Link, useNavigate } from 'react-router-dom';
import { useLeaveGuard, useUnsavedChanges } from '../components/UnsavedChanges';
import ConsentDialog from '../components/ConsentDialog';
import EmailConfirmationMessage from '../components/EmailConfirmationMessage';
import PasswordInput from '../components/PasswordInput';
import { consentDocument } from '../registration/consentDocument';

import mailIcon from "../assets/icons/mail.svg";
import lock1Icon from "../assets/icons/lock1.svg";
import lock2Icon from "../assets/icons/lock2.svg";

export default function Register() {
  const navigate = useNavigate();
  const [consent, setConsent] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [previewEmail, setPreviewEmail] = useState(false);
  const [pending, setPending] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [hasInput, setHasInput] = useState(false);
  const { confirmLeave, setDirty } = useLeaveGuard();
  useUnsavedChanges(!registered && !previewEmail && hasInput);
  const inFlight = useRef(false);
  const canAgree = Boolean(consentDocument.approved && consentDocument.text && consentDocument.version) || import.meta.env.DEV;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    setFormMessage('');
    if (!canAgree) {
      setConsentError('');
      setFormMessage('Регистрация пока недоступна: текст согласия находится на согласовании.');
      return;
    }
    if (!consent) {
      setConsentError('Подтвердите согласие на обработку персональных данных.');
      event.currentTarget.querySelector<HTMLInputElement>('#personal-data-consent')?.focus();
      return;
    }
    setConsentError('');
    if (!event.currentTarget.reportValidity()) return;
    const values = new FormData(event.currentTarget);
    if (values.get('password') !== values.get('repeatPassword')) {
      setFormMessage('Пароли не совпадают.');
      return;
    }
    if (!consentDocument.approved) {
      setFormMessage('Текст согласия ещё не утверждён. Регистрация не отправлена. Предпросмотр доступен без создания аккаунта.');
      return;
    }
    const form = event.currentTarget;
    inFlight.current = true; setPending(true);
    try {
      await createAuthApi(import.meta.env.VITE_API_BASE_URL || '/api').register({
        email: String(values.get('email')).trim(), password: String(values.get('password')),
        confirmPassword: String(values.get('repeatPassword')), personalDataConsent: consent,
      });
      form.reset(); setConsent(false); setRegistered(true);
      setDirty(false);
      navigate('/login', { replace: true, state: { notice: 'Аккаунт создан. Войдите с email и паролем.' } });
    } catch (error) { setFormMessage(error instanceof Error ? error.message : 'Не удалось зарегистрироваться.'); }
    finally { inFlight.current = false; setPending(false); }
  }

  if (registered) return <main className="flex min-h-screen flex-col items-center bg-[#f7f8f4] px-4 py-6"><Logo /><section role="status" className="mt-4 max-w-[504px] rounded-3xl bg-white p-7 text-center"><h2 className="text-xl">Аккаунт создан</h2><p className="mt-3 text-sm">Подтверждение почты пока не подключено: письмо не отправлялось.</p><Link to="/login" className="mt-5 inline-block text-green-800 underline">Перейти ко входу</Link></section></main>;

  if (previewEmail && import.meta.env.DEV) return (
    <main className="flex min-h-screen flex-col items-center bg-[#f7f8f4] px-4 py-6">
      <Logo />
      <EmailConfirmationMessage preview onBack={() => { setPreviewEmail(false); setConsent(false); setConsentError(''); setFormMessage(''); }} />
    </main>
  );
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#f7f8f4] px-4 py-4">
      <section aria-label="Регистрация" className="w-full max-w-[438px] rounded-[24px] border border-[#eeeeea] bg-white px-5 pb-4 pt-[14px] shadow-[0_1px_3px_rgba(0,0,0,0.16)] sm:px-[46px]">
        <div className="-mx-3 sm:-mx-7"><Logo compact /></div>
        <h2 className="mb-3 mt-1 break-words text-center text-[21px] font-bold text-[#171717]">
          Регистрация
        </h2>

        <form
          className="space-y-[9px]"
          onChange={event => setHasInput(Array.from(new FormData(event.currentTarget).values()).some(Boolean))}
          noValidate
          onSubmit={handleSubmit}
          aria-busy={pending}
        >
          {/* Email */}
          <div>
            <label
              htmlFor="email"
              className="mb-0.5 block px-[10px] text-[16px] font-bold leading-tight text-[#285d25]"
            >
              Email
            </label>

            <div className="flex h-[43px] items-center gap-4 rounded-[16px] border-2 border-[#285d25] px-3">
              <img
                src={mailIcon}
                alt=""
                className="h-6 w-6 shrink-0 object-contain"
              />

              <input
                id="email"
                name="email"
                autoComplete="email"
                required
                type="email"
                placeholder="Введите ваш email"
                className="w-full bg-transparent text-sm font-bold text-[#183d20] outline-none placeholder:text-[#858b85]"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="password"
              className="mb-0.5 block px-[10px] text-[16px] font-bold leading-tight text-[#285d25]"
            >
              Пароль
            </label>

            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={8}
              placeholder="Придумайте пароль"
              wrapperClassName="flex h-[43px] items-center gap-4 rounded-[16px] border-2 border-[#285d25] pl-3 pr-11"
              leadingIcon={<img src={lock1Icon} alt="" className="h-6 w-6 shrink-0 object-contain" />}
              className="flex-1 bg-transparent text-sm font-bold text-[#183d20] outline-none placeholder:text-[#858b85]"
            />
          </div>

          {/* Repeat password */}
          <div>
            <label
              htmlFor="repeatPassword"
              className="mb-0.5 block px-[10px] text-[16px] font-bold leading-tight text-[#285d25]"
            >
              Повторите пароль
            </label>

            <PasswordInput
              id="repeatPassword"
              name="repeatPassword"
              visibilityLabel="подтверждение пароля"
              autoComplete="new-password"
              required
              minLength={8}
              placeholder="Повторите пароль"
              wrapperClassName="flex h-[43px] items-center gap-4 rounded-[16px] border-2 border-[#285d25] pl-3 pr-11"
              leadingIcon={<img src={lock2Icon} alt="" className="h-6 w-6 shrink-0 object-contain" />}
              className="flex-1 bg-transparent text-sm font-bold text-[#183d20] outline-none placeholder:text-[#858b85]"
            />
          </div>

          <div className="pt-3">
            <div className="flex items-start gap-3 text-sm leading-relaxed text-[#183d20]">
              <input id="personal-data-consent" name="personalDataConsent" type="checkbox" checked={consent} disabled={!canAgree} onChange={(event) => { setConsent(event.target.checked); if (event.target.checked) setConsentError(''); setFormMessage(''); }} aria-invalid={Boolean(consentError)} aria-describedby={consentError ? 'consent-error consent-note' : 'consent-note'} className="mt-1 h-5 w-5 shrink-0 accent-[#2e9b62] focus-visible:outline-2 focus-visible:outline-green-700" />
              <div><label htmlFor="personal-data-consent">Я согласен на обработку персональных данных.</label>{' '}
                <button type="button" aria-haspopup="dialog" onClick={() => setConsentOpen(true)} className="auth-action-feedback rounded text-[#285d25] underline underline-offset-2">Текст согласия</button>
              </div>
            </div>
            <p id="consent-note" className="mt-2 text-xs leading-relaxed text-[#687468]">{consentDocument.approved ? `Версия текста согласия: ${consentDocument.version}.` : 'Макет: текст согласия добавлен как черновик и находится на согласовании. Реальная регистрация недоступна.'}</p>
            {consentError && <p id="consent-error" role="alert" className="mt-2 text-sm text-red-700">{consentError}</p>}
          </div>
          {formMessage && <p role="alert" className="text-sm leading-relaxed text-red-700">{formMessage}</p>}
          {/* Register button */}
          <button
            type="submit"
            disabled={!canAgree || pending}
            aria-describedby={consentDocument.approved ? 'consent-note' : 'registration-unavailable consent-note'}
            className="auth-action-feedback font-unbounded mt-1 min-h-11 w-full break-words rounded-full bg-[#3ba273] px-2 py-[9px] text-sm font-bold text-white enabled:hover:bg-[#318b62] enabled:active:bg-[#287650] disabled:opacity-50 disabled:cursor-not-allowed sm:text-[17px]"
          >
            {pending ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
          </button>
        </form>
      <p className="mt-4 text-center text-[14px] font-bold text-[#123d12]">
        Уже есть аккаунт?{" "}
        <Link
          to="/login"
          className="font-bold text-[#3ba273] transition-colors hover:underline active:text-[#318b62] focus-visible:underline focus-visible:outline-hidden motion-reduce:transition-none"
        >
          Войти
        </Link>
      </p>
      {!consentDocument.approved && <p id="registration-unavailable" className="mt-4 text-center text-sm text-[#687468]">Регистрация станет доступна после утверждения текста согласия.</p>}
      </section>
      {import.meta.env.DEV && <button type="button" onClick={() => confirmLeave(() => { setHasInput(false); setPreviewEmail(true); })} className="auth-action-feedback mt-3 rounded-lg border border-[#cbdcc7] px-4 py-2 text-xs text-[#45643b] hover:bg-white">Предпросмотр сообщения о почте (без отправки)</button>}
      <ConsentDialog open={consentOpen} onClose={() => setConsentOpen(false)} />
    </main>
  );
}
