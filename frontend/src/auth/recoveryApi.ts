import { RECOVERY_INVALID_MESSAGE, validateRecoveryEmail, validateNewPassword } from './recovery.ts';

export class RecoveryApiError extends Error {
  readonly status: number;
  readonly invalidToken: boolean;
  constructor(message: string, status: number, invalidToken = false) { super(message); this.status = status; this.invalidToken = invalidToken; }
}

export function createRecoveryApi(base = '/api', request: typeof fetch = fetch) {
  async function post(path: string, payload: object, expected: number, signal?: AbortSignal): Promise<void> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(abort, 10000);
    try {
      if (controller.signal.aborted) throw new DOMException('Отменено', 'AbortError');
      const response = await request(`${base.replace(/\/$/, '')}/auth/${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload), signal: controller.signal,
      });
      if (response.status === expected) return;
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const invalidToken = (path === 'reset-password/validate' && response.status === 400) || path === 'reset-password' && response.status === 400 &&
          !!data && typeof data === 'object' && 'message' in data && data.message === 'Reset token is invalid or expired';
        throw new RecoveryApiError(invalidToken ? RECOVERY_INVALID_MESSAGE
          : response.status === 429 ? 'Слишком много попыток. Подождите немного и повторите.'
          : response.status === 400 ? 'Проверьте заполнение полей.'
          : 'Сервис временно недоступен. Попробуйте позже.', response.status, invalidToken);
      }
      throw new Error('Сервер не подтвердил выполнение запроса. Попробуйте позже.');
    } catch (error) {
      if (signal?.aborted) throw new DOMException('Отменено', 'AbortError');
      if (error instanceof RecoveryApiError) throw error;
      throw new Error(path === 'reset-password/validate' ? 'Не удалось проверить ссылку. Проверьте подключение и повторите попытку.' : path === 'reset-password'
        ? 'Не удалось подтвердить смену пароля. Попробуйте войти с новым паролем, прежде чем повторять действие.'
        : 'Не удалось подтвердить отправку запроса. Проверьте подключение и повторите попытку.');
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  }
  return {
    async validateToken(token: string, signal?: AbortSignal) {
      if (!token.trim()) throw new RecoveryApiError(RECOVERY_INVALID_MESSAGE, 400, true);
      await post('reset-password/validate', { token: token.trim() }, 204, signal);
    },
    async requestReset(email: string, signal?: AbortSignal) {
      const error = validateRecoveryEmail(email);
      if (error) throw new Error(error);
      await post('forgot-password', { email: email.trim() }, 202, signal);
    },
    async resetPassword(token: string, newPassword: string, signal?: AbortSignal) {
      if (!token.trim()) throw new RecoveryApiError(RECOVERY_INVALID_MESSAGE, 400, true);
      const error = validateNewPassword(newPassword);
      if (error) throw new Error(error);
      await post('reset-password', { token: token.trim(), newPassword }, 204, signal);
    },
  };
}
