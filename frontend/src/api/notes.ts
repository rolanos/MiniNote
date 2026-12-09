import { fetchApi } from './http';

export { ApiError } from './http';

export interface NoteListItem {
  id: string;
  title: string;
  preview: string;
  notebookId: string;
  notebookName: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  sortPosition: number | null;
  isPinned: boolean;
}

export interface Note extends Omit<NoteListItem, 'preview'> {
  content: string;
  version: number;
  deletedAt: string | null;
  tags: Tag[];
}

export interface Notebook {
  id: string;
  name: string;
}

export type Tag = Notebook;

export type NoteSort = 'manual' | 'title' | 'created' | 'modified';

export interface NoteFilter {
  notebookId?: string;
  tagId?: string;
  query?: string;
  trash?: boolean;
  archive?: boolean;
  sort?: NoteSort;
}

export interface OrganizationChange {
  notebookId?: string;
  tagName?: string;
  removeTagId?: string;
  isPinned?: boolean;
}

export interface NoteDraft {
  title: string;
  content: string;
}

export interface NoteTemplate extends NoteDraft {
  id: string;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetchApi(path, options);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function reorderItem(list: 'notes' | 'notebooks', id: string, targetId: string, before: boolean): Promise<void> {
  return request(`/api/${list}/${encodeURIComponent(id)}/position`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetId, before }),
  });
}

export function listNotes(filter: NoteFilter, signal?: AbortSignal): Promise<NoteListItem[]> {
  const params = new URLSearchParams();
  if (filter.trash) params.set('trash', 'true');
  if (filter.archive) params.set('archive', 'true');
  if (filter.sort && filter.sort !== 'manual') params.set('sort', filter.sort);
  if (filter.notebookId) params.set('notebookId', filter.notebookId);
  if (filter.tagId) params.set('tagId', filter.tagId);
  if (filter.query) params.set('query', filter.query);
  const query = params.toString();
  return request(query ? `/api/notes?${query}` : '/api/notes', { signal });
}

export function getNote(id: string, signal?: AbortSignal): Promise<Note> {
  return request(`/api/notes/${encodeURIComponent(id)}`, { signal });
}

export function updateNote(id: string, draft: NoteDraft, version: number): Promise<Note> {
  return request(`/api/notes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...draft, version }),
  });
}

export function createNote(draft: NoteDraft, requestId: string, notebookId?: string): Promise<Note> {
  return request('/api/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId },
    body: JSON.stringify({ ...draft, notebookId }),
  });
}

export function listTemplates(signal: AbortSignal): Promise<NoteTemplate[]> {
  return request('/api/templates', { signal });
}

export function saveNoteAsTemplate(id: string): Promise<NoteTemplate> {
  return request('/api/templates/' + encodeURIComponent(id), { method: 'PUT' });
}

export function deleteTemplate(id: string): Promise<void> {
  return request('/api/templates/' + encodeURIComponent(id), { method: 'DELETE' });
}

export function listNotebooks(signal: AbortSignal): Promise<Notebook[]> {
  return request('/api/notebooks', { signal });
}

export function listTags(signal: AbortSignal): Promise<Tag[]> {
  return request('/api/tags', { signal });
}

export function createNotebook(name: string): Promise<Notebook> {
  return request('/api/notebooks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
}

export function organizeNote(note: Note, change: OrganizationChange): Promise<Note> {
  return request(`/api/notes/${encodeURIComponent(note.id)}/organization`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...change, version: note.version }),
  });
}

export function setNoteInTrash(note: Note, trash: boolean): Promise<Note> {
  return request(`/api/notes/${encodeURIComponent(note.id)}/${trash ? 'trash' : 'restore'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: note.version }),
  });
}

export function setNoteArchived(note: Note, archived: boolean): Promise<Note> {
  return request(`/api/notes/${encodeURIComponent(note.id)}/${archived ? 'archive' : 'unarchive'}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: note.version }),
  });
}

export function duplicateNote(note: Note, requestId: string): Promise<Note> {
  return request(`/api/notes/${encodeURIComponent(note.id)}/duplicate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': requestId },
    body: JSON.stringify({ version: note.version }),
  });
}
