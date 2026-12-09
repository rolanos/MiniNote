import { useEffect, useRef, useState } from 'react';
import { getBackup, importBackup, maxBackupBytes, previewBackup, type BackupPreview } from '../../api/backups';
import { ApiError } from '../../api/http';
import { Icon } from '../../components/Icon';
import { downloadFile } from '../../utils/download';
import { errorMessage } from '../../utils/errors';

type SelectedBackup = { file: File; summary: BackupPreview };
type Step = { kind: 'choose' } | { kind: 'preview' | 'confirm'; selected: SelectedBackup } | { kind: 'done' };

export function BackupDialog({ onClose, saveChanges, onImported }: {
  onClose: () => void;
  saveChanges: () => Promise<boolean>;
  onImported: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const [busy, setBusy] = useState<'preview' | 'download' | 'import' | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => heading.current?.focus(), [step.kind]);

  async function choose(file: File) {
    if (busy) return;
    setError('');
    setMessage('');
    if (file.size > maxBackupBytes) {
      setError('Выберите файл размером до 64 МБ.');
      return;
    }
    setBusy('preview');
    try {
      const summary = await previewBackup(file);
      setStep({ kind: 'preview', selected: { file, summary } });
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 400 && /could not|is required|expected|LineNumber/i.test(cause.message)
        ? 'Файл не распознан. Выберите резервную копию MiniNote в формате JSON.' : errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    setBusy('download');
    setError('');
    setMessage('');
    try {
      if (!await saveChanges()) throw new Error('Не удалось сохранить заметку. Закройте окно и проверьте изменения в редакторе.');
      const backup = await getBackup();
      downloadFile(backup.blob, backup.name);
      setMessage('Скачивание копии началось.');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  async function replace(file: File) {
    setBusy('import');
    setError('');
    setMessage('');
    try {
      if (!await saveChanges()) {
        setError('Не удалось сохранить заметку. Закройте окно и проверьте изменения в редакторе.');
        return;
      }
      await importBackup(file);
      setStep({ kind: 'done' });
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status < 500 ? errorMessage(cause)
        : `${errorMessage(cause)} Проверьте список заметок перед повторным импортом.`);
    } finally {
      setBusy(null);
    }
  }

  function close() {
    if (busy) return;
    dialog.current?.close();
    if (step.kind === 'done') onImported();
    else onClose();
  }

  function goToStep(next: Step) {
    setError('');
    setMessage('');
    setStep(next);
  }

  const progress = busy === 'preview' ? 'Проверяем файл…' : busy === 'download' ? 'Готовим копию…' : 'Восстанавливаем данные…';
  const title = step.kind === 'preview' ? 'Предпросмотр импорта' : step.kind === 'confirm' ? 'Заменить данные?'
    : step.kind === 'done' ? 'Копия восстановлена' : 'Резервные копии';

  return (
    <dialog ref={dialog} className="app-dialog backup-dialog" aria-labelledby="backup-title"
      onCancel={event => { event.preventDefault(); close(); }}>
      <h2 ref={heading} id="backup-title" tabIndex={-1}>{title}</h2>
      {step.kind === 'choose' && <>
        <div className="backup-download-row">
          <div><strong>Сохранить всё рабочее пространство</strong><p>Файл JSON со всеми заметками и настройками списков.</p></div>
          <button type="button" className="button button-secondary" disabled={Boolean(busy)} onClick={() => void download()}>
            <Icon name="download" size={18} />Скачать JSON
          </button>
        </div>
        <div className="backup-dropzone" onDragOver={event => {
          if (event.dataTransfer.types.includes('Files')) event.preventDefault();
        }} onDrop={event => {
          event.preventDefault();
          if (event.dataTransfer.files.length === 1) void choose(event.dataTransfer.files[0]);
          else if (!busy) setError('Выберите один файл резервной копии.');
        }}>
          <Icon name="upload" size={24} />
          <strong>Восстановить из копии</strong>
          <p>Перетащите резервную копию MiniNote сюда или выберите файл JSON до 64 МБ.</p>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Файл резервной копии"
            disabled={Boolean(busy)} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void choose(file);
            }} />
          <button type="button" className="button button-primary" disabled={Boolean(busy)} onClick={() => fileInput.current?.click()}>
            Выбрать файл
          </button>
        </div>
      </>}
      {step.kind === 'preview' && <>
        <p className="backup-filename">{step.selected.file.name} · формат {step.selected.summary.version}</p>
        <dl className="backup-stats">
          <div><dt>Блокноты</dt><dd>{step.selected.summary.notebooks}</dd></div>
          <div><dt>Заметки</dt><dd>{step.selected.summary.activeNotes}</dd></div>
          <div><dt>В корзине</dt><dd>{step.selected.summary.trashedNotes}</dd></div>
          <div><dt>В архиве</dt><dd>{step.selected.summary.archivedNotes ?? 0}</dd></div>
          <div><dt>Теги</dt><dd>{step.selected.summary.tags}</dd></div>
          {step.selected.summary.templates != null && <div><dt>Шаблоны</dt><dd>{step.selected.summary.templates}</dd></div>}
        </dl>
        <p className="backup-warning">При импорте содержимое файла полностью заменит текущие данные.</p>
        <button type="button" className="text-button" disabled={Boolean(busy)} onClick={() => void download()}>
          <Icon name="download" size={17} />Скачать текущую копию
        </button>
      </>}
      {step.kind === 'confirm' && <p className="backup-warning">Файл «{step.selected.file.name}» заменит текущие заметки, блокноты, теги, архив и корзину{step.selected.summary.templates != null ? ', а также шаблоны' : ''}.</p>}
      {step.kind === 'done' && <p>Данные из файла готовы к работе.</p>}
      {(busy || message) && <p className="backup-status" role="status">{busy ? progress : message}</p>}
      {error && <p className="backup-error" role="alert">{error}</p>}
      <div className="dialog-actions backup-actions">
        <button type="button" className="button button-secondary" disabled={Boolean(busy)} onClick={close}>
          {step.kind === 'done' ? 'Открыть заметки' : step.kind === 'choose' ? 'Закрыть' : 'Отмена'}
        </button>
        {step.kind === 'preview' && <>
          <button type="button" className="button button-secondary" disabled={Boolean(busy)}
            onClick={() => goToStep({ kind: 'choose' })}>Другой файл</button>
          <button type="button" className="button button-primary" disabled={Boolean(busy)}
            onClick={() => goToStep({ kind: 'confirm', selected: step.selected })}>Продолжить</button>
        </>}
        {step.kind === 'confirm' && <>
          <button type="button" className="button button-secondary" disabled={Boolean(busy)}
            onClick={() => goToStep({ kind: 'preview', selected: step.selected })}>Назад</button>
          <button type="button" className="button backup-replace" disabled={Boolean(busy)}
            onClick={() => void replace(step.selected.file)}>Заменить данные</button>
        </>}
      </div>
    </dialog>
  );
}
