import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PasswordRecoveryScreen, { type RecoveryStatus } from '../components/PasswordRecoveryScreen';

const scenarios: { id: string; name: string; kind: 'forgot' | 'reset'; status: RecoveryStatus }[] = [
  { id: 'forgot', name: 'Email — форма → загрузка → успех', kind: 'forgot', status: 'idle' },
  { id: 'forgot-error', name: 'Email — ошибка отправки (повторить)', kind: 'forgot', status: 'error' },
  { id: 'forgot-success', name: 'Email — нейтральное сообщение об отправке', kind: 'forgot', status: 'success' },
  { id: 'forgot-pending', name: 'Email — загрузка', kind: 'forgot', status: 'pending' },
  { id: 'forgot-unavailable', name: 'Email — сервис недоступен (реальная страница)', kind: 'forgot', status: 'unavailable' },
  { id: 'reset', name: 'Новый пароль — форма → загрузка → успех', kind: 'reset', status: 'idle' },
  { id: 'reset-error', name: 'Новый пароль — ошибка сохранения (повторить)', kind: 'reset', status: 'error' },
  { id: 'reset-success', name: 'Новый пароль — успешное сохранение', kind: 'reset', status: 'success' },
  { id: 'reset-pending', name: 'Новый пароль — загрузка', kind: 'reset', status: 'pending' },
  { id: 'reset-unavailable', name: 'Новый пароль — проверка ссылки недоступна', kind: 'reset', status: 'unavailable' },
  { id: 'reset-expired', name: 'Ссылка — срок действия истёк', kind: 'reset', status: 'expired' },
  { id: 'reset-used', name: 'Ссылка — уже использована', kind: 'reset', status: 'used' },
  { id: 'reset-invalid', name: 'Ссылка — недействительна', kind: 'reset', status: 'invalid' },
];

export default function PasswordRecoveryPreview() {
  const navigate = useNavigate();
  const [scenarioId, setScenarioId] = useState('forgot');
  const scenario = scenarios.find(item => item.id === scenarioId)!;
  const [status, setStatus] = useState(scenario.status);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (scenarioId !== 'reset' || status !== 'success') return;
    const redirect = setTimeout(() => navigate('/login', {
      replace: true,
      state: { notice: 'Предпросмотр: показан переход ко входу после сохранения. Пароль не изменён.' },
    }), 1800);
    return () => clearTimeout(redirect);
  }, [scenarioId, status, navigate]);
  function select(id: string) {
    if (timer.current) clearTimeout(timer.current);
    setScenarioId(id); setStatus(scenarios.find(item => item.id === id)!.status);
  }
  function submit() {
    if (timer.current) clearTimeout(timer.current);
    setStatus('pending');
    timer.current = setTimeout(() => { setStatus('success'); timer.current = null; }, 1200);
  }
  return <main className="recovery-page">
    <aside className="recovery-preview" aria-label="Настройки предпросмотра">
      <h1>№134 — предпросмотр восстановления пароля</h1>
      <p>Демонстрация интерфейса. Письма не отправляются, пароль не меняется. Используйте вымышленные данные. Доступно только при локальной разработке.</p>
      <label htmlFor="recovery-scenario">Состояние экрана</label>
      <select id="recovery-scenario" value={scenarioId} onChange={event => select(event.target.value)}>
        {scenarios.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <Link to="/forgot-password">Открыть обычную страницу</Link>
    </aside>
    <PasswordRecoveryScreen key={scenarioId} kind={scenario.kind} status={status} onSubmit={submit} />
  </main>;
}
