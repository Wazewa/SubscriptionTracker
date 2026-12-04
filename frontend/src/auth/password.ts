import { validateNewPassword } from './recovery.ts';
export type PasswordValues = { currentPassword: string; newPassword: string; confirmNewPassword: string };
export function validatePasswordChange(values: PasswordValues): Partial<Record<keyof PasswordValues, string>> {
  const errors: Partial<Record<keyof PasswordValues, string>> = {};
  if (!values.currentPassword.trim()) errors.currentPassword = 'Введите текущий пароль.';
  const passwordError = validateNewPassword(values.newPassword);
  if (passwordError) errors.newPassword = passwordError;
  else if (values.newPassword === values.currentPassword) errors.newPassword = 'Новый пароль должен отличаться от текущего.';
  if (!values.confirmNewPassword || values.newPassword !== values.confirmNewPassword) errors.confirmNewPassword = 'Пароли не совпадают.';
  return errors;
}
