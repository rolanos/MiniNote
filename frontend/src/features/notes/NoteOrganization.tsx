import { useId, useState } from 'react';
import type { Note, OrganizationChange, Tag } from '../../api/notes';
import { Icon } from '../../components/Icon';

export function NoteOrganization({ note, tags, disabled, onChange, onRestore, onUnarchive }: {
  note: Note;
  tags: Tag[];
  disabled: boolean;
  onChange: (change: OrganizationChange) => Promise<boolean>;
  onRestore: () => void;
  onUnarchive: () => void;
}) {
  const [tagName, setTagName] = useState('');
  const [tagError, setTagError] = useState('');
  const tagErrorId = useId();

  async function addTag() {
    const name = tagName.trim();
    if (disabled || !name) return;
    if (note.tags.some(tag => tag.name.toUpperCase() === name.toUpperCase())) {
      setTagError('Тег с таким названием уже добавлен к заметке.');
      return;
    }
    setTagError('');
    if (await onChange({ tagName: name })) setTagName('');
  }

  if (note.deletedAt || note.archivedAt) {
    return <div className="organization-controls">
      <div className="organization-actions">
        <span className="editor-mode">{note.deletedAt ? 'В корзине' : 'В архиве'} · {note.notebookName}</span>
        <button type="button" className="button button-secondary" disabled={disabled} onClick={note.deletedAt ? onRestore : onUnarchive}>
          <Icon name="refresh" size={17} />{note.deletedAt ? 'Восстановить заметку' : 'Вернуть из архива'}
        </button>
      </div>
      {note.tags.length > 0 && <div className="note-tags">
        {note.tags.map(tag => <span className="tag-chip" key={tag.id}>{tag.name}</span>)}
      </div>}
    </div>;
  }

  return (
    <div className="organization-controls">
      <div className="note-tags">
        {note.tags.map(tag => (
          <span className="tag-chip" key={tag.id}>
            <span>{tag.name}</span>
            <button type="button" aria-label={`Снять тег: ${tag.name}`} disabled={disabled}
              onClick={() => void onChange({ removeTagId: tag.id })}>×</button>
          </span>
        ))}
        <div className="tag-entry">
          <input className="control" aria-label="Добавить тег" placeholder="Название тега" list="existing-tags"
            maxLength={100} value={tagName} disabled={disabled}
            aria-invalid={tagError ? true : undefined} aria-describedby={tagError ? tagErrorId : undefined}
            onChange={event => {
              setTagName(event.target.value);
              setTagError('');
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void addTag();
              }
            }} />
          <datalist id="existing-tags">
            {tags.filter(tag => !note.tags.some(existing => existing.id === tag.id))
              .map(tag => <option key={tag.id} value={tag.name} />)}
          </datalist>
          <button type="button" className="text-button" disabled={disabled || !tagName.trim()} onClick={() => void addTag()}>
            <Icon name="plus" size={16} />Добавить тег
          </button>
        </div>
      </div>
      {tagError && <div id={tagErrorId} className="inline-error" role="alert">{tagError}</div>}
    </div>
  );
}
