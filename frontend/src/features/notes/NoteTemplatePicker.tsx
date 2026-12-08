import { useEffect, useId, useRef, useState } from 'react';
import type { NoteDraft } from '../../api/notes';
import { Icon } from '../../components/Icon';
import { noteTemplates } from './noteTemplates';

export function NoteTemplatePicker({ disabled, onSelect }: {
  disabled: boolean;
  onSelect: (draft: NoteDraft) => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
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
    <div className="template-picker" ref={container} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (open && event.key === 'Escape') { event.stopPropagation(); close(); }
    }}>
      <button ref={trigger} type="button" className="button button-secondary template-trigger" disabled={disabled}
        title="Создать из шаблона" aria-label="Создать из шаблона" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen(current => !current)}>
        <Icon name="template" size={19} />Из шаблона
      </button>
      {open && <div id={id} className="template-menu" role="group" aria-label="Шаблоны заметок">
        {noteTemplates.map((template, index) => <button key={template.title} ref={index === 0 ? first : undefined}
          type="button" className="text-button" disabled={disabled} onClick={() => {
            close();
            onSelect({ ...template });
          }}>
          <Icon name="note" size={17} />{template.title}
        </button>)}
      </div>}
    </div>
  );
}
