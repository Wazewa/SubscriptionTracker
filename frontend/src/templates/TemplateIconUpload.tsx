import { validateTemplateIcon } from './model';

export default function TemplateIconUpload({ file, onChange, onError }: {
  file: File | null; onChange: (file: File | null) => void; onError: (message: string) => void;
}) {
  function selectFile(selected: File | null): boolean {
    const error = selected ? validateTemplateIcon(selected) : undefined;
    if (error) { onError(error); onChange(null); return false; }
    onChange(selected);
    return true;
  }
  return <label className="template-upload block"
    onDragOver={event => event.preventDefault()}
    onDrop={event => { event.preventDefault(); selectFile(event.dataTransfer.files[0] || null); }}>
    Иконка
    <span className="template-drop">↑ Загрузите новую иконку
      <small>Перетащите файл сюда или выберите на компьютере</small>
      <small>PNG или WebP, до 1 МБ</small>
      {file && <small>{file.name}</small>}
      <input type="file" accept="image/png,image/webp" onChange={event => {
        if (!selectFile(event.target.files?.[0] || null)) event.target.value = '';
      }} />
    </span>
  </label>;
}
