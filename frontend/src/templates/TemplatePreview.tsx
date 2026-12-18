import SubscriptionIcon from '../components/SubscriptionIcon';
import { useObjectUrl } from '../components/useObjectUrl';
import { templatePeriodLabels, type TemplateInput } from './model';

export default function TemplatePreview({ input, file, iconUrl }: {
  input: TemplateInput; file: File | null; iconUrl?: string;
}) {
  const localIcon = useObjectUrl(file);
  return <aside className="template-preview">
    <div className="template-panel">
      <strong>Предпросмотр шаблона</strong>
      <p className="text-xs text-gray-500">Так будет выглядеть шаблон в каталоге</p>
      <div className="template-preview-card">
        <div className="flex items-center gap-3">
          {localIcon ? <img src={localIcon} alt="" className="h-14 w-14 rounded-xl object-contain" />
            : <SubscriptionIcon name={input.name || 'Шаблон'} iconUrl={iconUrl} />}
          <span><b>{input.name || 'Название шаблона'}</b><span className="block text-sm">{input.description || 'Описание сервиса'}</span></span>
        </div>
        <p className="template-price">{input.amount == null ? 'Стоимость не указана' : `${input.amount} ₽`}
          <span> / {input.period ? templatePeriodLabels[input.period] : 'Период не указан'}</span>
        </p>
      </div>
    </div>
    <p className="template-warning">Иконка и описание обновятся во всех связанных подписках.<br /><br />Название — только у пользователей, которые не меняли его самостоятельно.<br /><br />Финансовые условия и личные настройки сохранятся.</p>
  </aside>;
}
