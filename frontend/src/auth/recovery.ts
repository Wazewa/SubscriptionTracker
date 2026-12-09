export const RECOVERY_SENT_MESSAGE = 'Если аккаунт с таким Email существует, на него будет отправлена ссылка для восстановления пароля';
export const RECOVERY_INVALID_MESSAGE = 'Ссылка для восстановления пароля недействительна или срок её действия истёк';
export const RECOVERY_UNAVAILABLE_MESSAGE = 'Восстановление пароля пока недоступно. Попробуйте позже.';

export type ResetPasswordValues = { newPassword: string; confirmNewPassword: string };

export function validateRecoveryEmail(email: string): string | undefined {
  if (!email.trim()) return 'Введите Email.';
  if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) return 'Введите корректный Email.';
}

export function validateNewPassword(password: string): string | undefined {
  if (!password.trim() || password.length < 8 || password.length > 72 || new TextEncoder().encode(password).length > 72) {
    return 'Новый пароль — от 8 до 72 символов, не более 72 байт UTF-8.';
  }
}

export function validateResetPassword(values: ResetPasswordValues): Partial<Record<keyof ResetPasswordValues, string>> {
  const errors: Partial<Record<keyof ResetPasswordValues, string>> = {};
  const passwordError = validateNewPassword(values.newPassword);
  if (passwordError) errors.newPassword = passwordError;
  if (!values.confirmNewPassword) errors.confirmNewPassword = 'Повторите новый пароль.';
  else if (values.newPassword !== values.confirmNewPassword) errors.confirmNewPassword = 'Пароли не совпадают.';
  return errors;
}

// Presence is not verification. The backend validates expiry and one-time use when the new password is submitted.
export function hasRecoveryToken(search: string): boolean {
  const tokens = new URLSearchParams(search).getAll('token');
  return tokens.length === 1 && tokens[0].trim().length > 0;
}
