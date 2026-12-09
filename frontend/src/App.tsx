import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, duplicateNote, getNote, listNotebooks, listTags, organizeNote, reorderItem, saveNoteAsTemplate, setNoteArchived, setNoteInTrash, type Note, type Notebook, type NoteSort, type OrganizationChange, type Tag } from './api/notes';
import { Icon } from './components/Icon';
import { BackupDialog } from './features/backups/BackupDialog';
import { NoteEditor } from './features/notes/NoteEditor';
import { NoteOrganization } from './features/notes/NoteOrganization';
import { NotebookSidebar, type NoteMove, type NoteView } from './features/notes/NotebookSidebar';
import { NotesPanel } from './features/notes/NotesPanel';
import { NoteTemplatePicker } from './features/notes/NoteTemplatePicker';
import { useNoteEditor } from './features/notes/useNoteEditor';
import { useNotes } from './features/notes/useNotes';
import { noteDragType } from './features/notes/useReorderDrop';
import { UnsavedChangesDialog } from './features/notes/UnsavedChangesDialog';
import { errorMessage } from './utils/errors';
import { downloadMarkdown } from './utils/download';
import { readMarkdown } from './utils/importMarkdown';

export function App() {
  const [view, setView] = useState<NoteView>({ kind: 'active' });
  const [query, setQuery] = useState('');
  const [tagId, setTagId] = useState('');
  const [sort, setSort] = useState<NoteSort>(() => {
    try {
      const saved = localStorage.getItem('mininote.noteSort');
      return saved === 'title' || saved === 'created' || saved === 'modified' ? saved : 'manual';
    } catch { return 'manual'; }
  });
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [notebooksError, setNotebooksError] = useState('');
  const [tagsError, setTagsError] = useState('');
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [move, setMove] = useState<NoteMove | null>(null);
  const [moveStatus, setMoveStatus] = useState('');
  const [reordering, setReordering] = useState(false);
  const [reorderError, setReorderError] = useState('');
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [importError, setImportError] = useState('');
  const [readingMarkdown, setReadingMarkdown] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateStatus, setTemplateStatus] = useState('');
  const [templateError, setTemplateError] = useState('');
  const markdownInput = useRef<HTMLInputElement>(null);
  const duplicateAttempts = useRef(new Map<string, { note: Note; requestId: string }>());
  const trash = view.kind === 'trash';
  const archive = view.kind === 'archive';
  const notebookId = view.kind === 'active' ? view.notebookId : undefined;
  const search = query.trim();
  const filter = useMemo(() => trash ? { trash: true } : archive ? { archive: true } : { notebookId, tagId, query: search, sort },
    [trash, archive, notebookId, tagId, search, sort]);
  const { notes, loading, error, upsert, reload } = useNotes(filter);
  const editor = useNoteEditor(upsert);
  const selectedNote = 'note' in editor.state ? editor.state.note : null;
  const currentNoteId = 'noteId' in editor.state ? editor.state.noteId : selectedNote?.id;
  const announcement = selectedNote ? `Открыта заметка «${selectedNote.title}».` : '';
  const canReorderNotes = !trash && !archive && sort === 'manual' && !loading && !error && !editor.organizing && !reordering && notes.length > 1;
  const canDragNote = !trash && !archive && !editor.organizing && !reordering && editor.state.status !== 'loading'
    && (canReorderNotes || notebooks.length > 1);
  const createDisabled = trash || archive || editor.organizing || readingMarkdown || (editor.state.status === 'saving' && !editor.state.note);

  useEffect(() => {
    const controller = new AbortController();
    setNotebooksError('');
    setTagsError('');
    listNotebooks(controller.signal)
      .then(nextNotebooks => {
        if (controller.signal.aborted) return;
        setNotebooks(current => Array.from(new Map([...nextNotebooks, ...current].map(item => [item.id, item])).values()));
      })
      .catch(cause => {
        if (!controller.signal.aborted) setNotebooksError(errorMessage(cause));
      });
    listTags(controller.signal)
      .then(nextTags => {
        if (controller.signal.aborted) return;
        setTags(nextTags);
        setTagId(current => nextTags.some(tag => tag.id === current) ? current : '');
      })
      .catch(cause => {
        if (!controller.signal.aborted) setTagsError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [catalogRevision]);

  function selectView(next: NoteView) {
    setMove(null);
    setMoveStatus('');
    if (next.kind === view.kind && (next.kind !== 'active' || next.notebookId === notebookId)) return;
    editor.switchView(() => setView(next));
  }

  const start = () => {
    setMove(null);
    editor.start(notebookId);
  };

  async function importMarkdown(file: File) {
    setImportError('');
    setReadingMarkdown(true);
    try {
      const draft = await readMarkdown(file);
      setMove(null);
      editor.start(notebookId, draft);
    } catch (cause) {
      setImportError(errorMessage(cause));
    } finally {
      setReadingMarkdown(false);
    }
  }

  async function moveNote(notebook: Notebook) {
    if (!move || notebook.id === move.notebookId || trash) return;
    const sourceId = move.id;
    setMove(null);
    setMoveStatus('');
    const success = await editor.changeOrganization(note => note.notebookId === notebook.id
      ? Promise.resolve(note) : organizeNote(note, { notebookId: notebook.id }), false, sourceId);
    if (success) setMoveStatus(`Заметка перенесена в «${notebook.name}».`);
  }

  async function changeTags(change: OrganizationChange) {
    const saved = await editor.changeOrganization(note => organizeNote(note, change));
    if (saved) refreshCatalog();
    return saved;
  }

  async function toggleTrash() {
    const saved = await editor.changeOrganization(note => setNoteInTrash(note, !note.deletedAt), true);
    if (saved) refreshCatalog();
  }

  async function toggleArchive(id: string) {
    const saved = await editor.changeOrganization(note => setNoteArchived(note, !note.archivedAt), true, id);
    if (saved) refreshCatalog();
  }

  async function duplicate(id: string) {
    await editor.changeOrganization(async note => {
      const attempt = duplicateAttempts.current.get(id) ?? { note, requestId: crypto.randomUUID() };
      duplicateAttempts.current.set(id, attempt);
      try {
        const copy = await duplicateNote(attempt.note, attempt.requestId);
        duplicateAttempts.current.delete(id);
        return copy;
      } catch (cause) {
        if (cause instanceof ApiError && cause.status < 500) duplicateAttempts.current.delete(id);
        throw cause;
      }
    }, false, id);
  }

  async function downloadNote(id: string) {
    setDownloadError('');
    try {
      if (id === currentNoteId && !await editor.submit())
        throw new Error('Перед скачиванием нужно сохранить изменения заметки.');
      downloadMarkdown(await getNote(id));
    } catch (cause) {
      setDownloadError(errorMessage(cause));
    }
  }

  async function saveTemplate(id: string) {
    setSavingTemplate(true);
    setTemplateStatus('');
    setTemplateError('');
    try {
      if (id === currentNoteId && !await editor.submit())
        throw new Error('Сначала сохраните изменения заметки.');
      const { title } = await saveNoteAsTemplate(id);
      setTemplateStatus('Шаблон «' + title + '» сохранён.');
    } catch (cause) {
      setTemplateError('Не удалось сохранить шаблон. ' + errorMessage(cause));
    } finally {
      setSavingTemplate(false);
    }
  }

  function refreshCatalog() {
    setCatalogRevision(current => current + 1);
  }

  async function reorder(list: 'notes' | 'notebooks', id: string, targetId: string, before: boolean) {
    setReordering(true);
    setReorderError('');
    try {
      await reorderItem(list, id, targetId, before);
    } catch (cause) {
      setReorderError(`Не удалось сохранить порядок. ${errorMessage(cause)}`);
    } finally {
      if (list === 'notes') reload();
      else refreshCatalog();
      setReordering(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <a className="brand" href="/" aria-label="Мини-Evernote — главная">
          <span className="brand-mark"><span /><span /><span /></span>
          <span>Мини-Evernote</span>
        </a>
        <div className="header-note-actions">
          <input ref={markdownInput} type="file" accept=".md,text/markdown" hidden aria-label="Файл заметки Markdown"
            disabled={createDisabled} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importMarkdown(file);
            }} />
          <button type="button" className="button button-secondary import-note" disabled={createDisabled}
            title="Импорт заметки" onClick={() => { setImportError(''); markdownInput.current?.click(); }}>
            <Icon name="upload" size={19} /> Импорт заметки
          </button>
          <button className="button button-primary new-note" onClick={start} disabled={createDisabled}>
            <Icon name="plus" size={21} /> Новая заметка
          </button>
          <NoteTemplatePicker disabled={createDisabled} onSelect={draft => {
            setMove(null);
            editor.start(notebookId, draft);
          }} />
        </div>
      </header>
      {editor.organizationError && <div className="catalog-error" role="alert">{editor.organizationError}</div>}
      {reorderError && <div className="catalog-error" role="alert">{reorderError}</div>}
      {downloadError && <div className="catalog-error" role="alert">{downloadError}</div>}
      {importError && <div className="catalog-error" role="alert">{importError}</div>}
      {templateError && <div className="catalog-error" role="alert">{templateError}</div>}
      {templateStatus && <div className="template-save-status" role="status">{templateStatus}</div>}

      <main className="workspace">
        <NotebookSidebar notebooks={notebooks} view={view} disabled={editor.organizing} onSelect={selectView}
          move={move} onMove={notebook => void moveNote(notebook)} moveStatus={moveStatus}
          onBackups={() => setBackupsOpen(true)}
          onReorder={!reordering ? (id, targetId, before) => void reorder('notebooks', id, targetId, before) : undefined}
          onCreated={notebook => {
            setNotebooks(current => [...current.filter(item => item.id !== notebook.id), notebook]);
            selectView({ kind: 'active', notebookId: notebook.id });
          }} />

        <NotesPanel
          notes={notes}
          loading={loading}
          error={error}
          currentNoteId={currentNoteId}
          onCreate={start}
          onReload={reload}
          onDownload={id => void downloadNote(id)}
          onPin={id => void editor.changeOrganization(note => organizeNote(note, { isPinned: !note.isPinned }), false, id)}
          onArchive={id => void toggleArchive(id)}
          onDuplicate={id => void duplicate(id)}
          onSaveTemplate={savingTemplate ? undefined : id => void saveTemplate(id)}
          archive={archive}
          onSelect={id => {
            setMove(null);
            editor.select(id);
          }}
          trash={trash}
          sort={sort}
          onSort={next => {
            setSort(next);
            try { localStorage.setItem('mininote.noteSort', next); } catch { /* Sorting also works without storage. */ }
          }}
          query={query}
          onQuery={setQuery}
          tagId={tagId}
          onTag={setTagId}
          tags={tags}
          disabled={editor.organizing}
          canDrag={canDragNote}
          onReorder={canReorderNotes ? (id, targetId, before) => void reorder('notes', id, targetId, before) : undefined}
          onDragStart={(event, note) => {
            if (!canDragNote) {
              event.preventDefault();
              return;
            }
            event.dataTransfer.setData(noteDragType, note.id);
            event.dataTransfer.effectAllowed = 'move';
            setMoveStatus('');
            setMove(note);
          }}
          onDragEnd={() => setMove(null)}
        />

        <section className="editor-panel" aria-label="Редактор заметки">
          <NoteEditor
            state={editor.state}
            hasNotes={notes.length > 0}
            onStart={start}
            onChange={editor.change}
            onSubmit={editor.submit}
            onRetryLoad={() => currentNoteId && editor.select(currentNoteId)}
            onReloadConflict={editor.reloadConflict}
            onTrash={() => void toggleTrash()}
            trashView={trash || archive}
            organizing={editor.organizing}
            organization={selectedNote && <NoteOrganization key={selectedNote.id}
              note={selectedNote} tags={tags}
              disabled={editor.organizing || editor.state.status === 'conflict'}
              onChange={changeTags}
              onUnarchive={() => void toggleArchive(selectedNote.id)}
              onRestore={() => void toggleTrash()} />}
          />
        </section>
      </main>
      {(notebooksError || tagsError) && <div className="catalog-error" role="alert">
        <div>
          {notebooksError && <div>Не удалось загрузить блокноты. {notebooksError}</div>}
          {tagsError && <div>Не удалось загрузить теги. {tagsError}</div>}
        </div>
        <button type="button" className="text-button" onClick={refreshCatalog}>
          Повторить загрузку блокнотов и тегов
        </button>
      </div>}
      {editor.pendingDestination && <UnsavedChangesDialog
        onSave={editor.state.status === 'conflict' ? undefined : editor.saveAndNavigate}
        onDiscard={editor.discardAndNavigate}
        onCancel={editor.cancelNavigation}
      />}
      {backupsOpen && <BackupDialog saveChanges={editor.submit} onClose={() => setBackupsOpen(false)}
        onImported={() => window.location.reload()} />}
      <div className="visually-hidden" role="status" aria-live="polite">{announcement}</div>
    </div>
  );
}
