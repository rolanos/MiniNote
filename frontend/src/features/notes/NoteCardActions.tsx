import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';

export function NoteCardActions({ title, disabled, onDownload, onPin, isPinned, onArchive, archived, onDuplicate, onSaveTemplate }: {
  title: string;
  disabled: boolean;
  onDownload: () => void;
  onPin?: () => void;
  isPinned: boolean;
  onArchive?: () => void;
  archived: boolean;
  onDuplicate?: () => void;
  onSaveTemplate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    action.current?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={container} className="note-card-actions" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (event.key === 'Escape' && open) { event.stopPropagation(); close(); }
    }}>
      <button ref={trigger} type="button" className="card-actions-trigger" disabled={disabled}
        aria-label={`Действия заметки: ${title}`} aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(current => !current)}>
        <Icon name="more" size={19} />
      </button>
      {open && <div className="card-actions-menu" id={id}>
        {onPin && <button type="button" className="text-button" disabled={disabled} onClick={() => { close(); onPin(); }}>
          <Icon name="pin" size={17} />{isPinned ? 'Открепить' : 'Закрепить'}
        </button>}
        {onArchive && <button type="button" className="text-button" disabled={disabled} onClick={() => { close(); onArchive(); }}>
          <Icon name="archive" size={17} />{archived ? 'Вернуть из архива' : 'В архив'}
        </button>}
        {onDuplicate && <button type="button" className="text-button" disabled={disabled} onClick={() => { close(); onDuplicate(); }}>
          <Icon name="copy" size={17} />Дублировать
        </button>}
        {onSaveTemplate && <button type="button" className="text-button" disabled={disabled} onClick={() => { close(); onSaveTemplate(); }}>
          <Icon name="template" size={17} />Сохранить как шаблон
        </button>}
        <button ref={action} type="button" className="text-button" disabled={disabled} onClick={() => { close(); onDownload(); }}>
          <Icon name="download" size={17} />Скачать Markdown
        </button>
      </div>}
    </div>
  );
}
