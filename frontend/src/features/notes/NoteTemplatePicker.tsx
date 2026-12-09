import { useEffect, useId, useRef, useState } from 'react';
import { deleteTemplate, listTemplates, type NoteDraft, type NoteTemplate } from '../../api/notes';
import { Icon } from '../../components/Icon';
import { errorMessage } from '../../utils/errors';
import { resetTaskChecks } from './NoteBody';

export function NoteTemplatePicker({ disabled, onSelect }: {
  disabled: boolean;
  onSelect: (draft: NoteDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<NoteTemplate[] | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [retry, setRetry] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useEffect(() => {
    if (!open || deleting) return;
    const controller = new AbortController();
    listTemplates(controller.signal)
      .then(items => { if (!controller.signal.aborted) setTemplates(items); })
      .catch(cause => {
        if (!controller.signal.aborted) setError('Не удалось загрузить шаблоны. ' + errorMessage(cause));
      });
    return () => controller.abort();
  }, [open, deleting, retry]);

  useEffect(() => {
    if (open && templates && document.activeElement === trigger.current) first.current?.focus();
  }, [open, templates]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  async function remove(template: NoteTemplate) {
    trigger.current?.focus();
    setError('');
    setDeleting(true);
    try {
      await deleteTemplate(template.id);
      setTemplates(current => current?.filter(item => item.id !== template.id) ?? null);
    } catch (cause) {
      setError('Не удалось удалить шаблон. ' + errorMessage(cause));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="template-picker" ref={container} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (open && event.key === 'Escape') { event.stopPropagation(); close(); }
    }}>
      <button ref={trigger} type="button" className="button button-secondary template-trigger" disabled={disabled}
        title="Создать из шаблона" aria-label="Создать из шаблона" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => {
          if (open) { close(); return; }
          setTemplates(null);
          setError('');
          setOpen(true);
        }}>
        <Icon name="template" size={19} />Из шаблона
      </button>
      {open && <div id={id} className="template-menu" role="group" aria-label="Шаблоны заметок">
        {error && <p className="inline-error" role="alert">{error}</p>}
        {!templates && !error && <p role="status">Загружаем шаблоны…</p>}
        {!templates && error && <button type="button" className="text-button" onClick={() => {
          setError('');
          setRetry(current => current + 1);
        }}>Повторить загрузку</button>}
        {templates?.length === 0 && <p>Шаблонов пока нет</p>}
        {templates?.map((template, index) => <div key={template.id} className="template-row">
          <button ref={index === 0 ? first : undefined} type="button" className="text-button template-choice"
            title={template.title} disabled={disabled || deleting} onClick={() => {
              close();
              onSelect({ title: template.title, content: resetTaskChecks(template.content) });
            }}>
            <Icon name="note" size={17} /><span>{template.title}</span>
          </button>
          <button type="button" className="template-delete" disabled={disabled || deleting}
            aria-label={'Удалить шаблон: ' + template.title} title="Удалить шаблон" onClick={() => void remove(template)}>
            <Icon name="trash" size={17} />
          </button>
        </div>)}
      </div>}
    </div>
  );
}
