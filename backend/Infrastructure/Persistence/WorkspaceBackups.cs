using System.Data;
using Microsoft.EntityFrameworkCore;
using MiniNote.Application.Backups;
using MiniNote.Domain.Entities;
using MiniNote.Domain.Exceptions;

namespace MiniNote.Infrastructure.Persistence;

public sealed class WorkspaceBackups(NotesDbContext db, TimeProvider clock)
{
    public Task<WorkspaceBackup> ExportAsync(CancellationToken cancellationToken) =>
        db.Database.CreateExecutionStrategy().ExecuteAsync(async token =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, token);
            var notebooks = await db.Notebooks.AsNoTracking().OrderBy(n => n.Id)
                .Select(n => new BackupNotebook(n.Id, n.Name, n.SortPosition)).ToListAsync(token);
            var tags = await db.Tags.AsNoTracking().OrderBy(t => t.Id)
                .Select(t => new BackupTag(t.Id, t.Name)).ToListAsync(token);
            var notes = await db.Notes.AsNoTracking().Include(n => n.Tags).OrderBy(n => n.Id).ToListAsync(token);
            var templates = await db.NoteTemplates.AsNoTracking().OrderBy(t => t.Id).ToListAsync(token);
            var backup = new WorkspaceBackup
            {
                Format = WorkspaceBackup.FormatName, Version = WorkspaceBackup.CurrentVersion, Notebooks = notebooks,
                Tags = tags, Notes = notes.Select(n => new BackupNote(n.Id, n.NotebookId, n.Title, n.Content,
                    n.CreatedAt, n.DeletedAt, n.SortPosition, n.Tags.Select(t => t.Id).Order().ToArray(), n.CreationFingerprint,
                    n.IsPinned, n.UpdatedAt, n.ArchivedAt)).ToArray(),
                Templates = templates
            };
            await transaction.CommitAsync(token);
            return backup;
        }, cancellationToken);

    public async Task<BackupPreview> PreviewAsync(WorkspaceBackup backup, CancellationToken cancellationToken)
    {
        await ValidateAsync(backup, cancellationToken);
        var trash = backup.Notes.Count(note => note.DeletedAt.HasValue);
        var archive = backup.Notes.Count(note => note.DeletedAt is null && note.ArchivedAt.HasValue);
        return new BackupPreview(backup.Version, backup.Notebooks.Count, backup.Tags.Count,
            backup.Notes.Count - trash - archive, trash, archive, backup.Templates?.Count);
    }

    public async Task ImportAsync(WorkspaceBackup backup, CancellationToken cancellationToken)
    {
        await ValidateAsync(backup, cancellationToken);
        await db.Database.CreateExecutionStrategy().ExecuteAsync(async token =>
        {
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(token);
            await db.Database.ExecuteSqlRawAsync("""
                LOCK TABLE "Notes", "Notebooks", "Tags", "NoteTags", "NoteTemplates" IN SHARE ROW EXCLUSIVE MODE
                """, token);

            // Invalidate stale editors, even when a restored note retains its original ID.
            var currentVersion = await db.Notes.MaxAsync(note => (long?)note.Version, token) ?? 0;
            var version = Math.Max(currentVersion + 1, clock.GetUtcNow().ToUnixTimeMilliseconds());
            await db.Notes.ExecuteDeleteAsync(token);
            await db.Notebooks.ExecuteDeleteAsync(token);
            await db.Tags.ExecuteDeleteAsync(token);
            if (backup.Templates is { } templates)
            {
                await db.NoteTemplates.ExecuteDeleteAsync(token);
                db.NoteTemplates.AddRange(templates);
            }

            var notebooks = backup.Notebooks.ToDictionary(n => n.Id, n => Notebook.FromBackup(n.Id, n.Name, n.SortPosition));
            var tags = backup.Tags.ToDictionary(t => t.Id, t => Tag.FromBackup(t.Id, t.Name));
            db.Notebooks.AddRange(notebooks.Values);
            db.Tags.AddRange(tags.Values);
            db.Notes.AddRange(backup.Notes.Select(n => Note.FromBackup(n.Id, n.Title, n.Content, n.CreatedAt.UtcDateTime,
                n.DeletedAt?.UtcDateTime, n.SortPosition, version, notebooks[n.NotebookId], n.TagIds.Select(id => tags[id]),
                n.CreationFingerprint, n.IsPinned, n.UpdatedAt?.UtcDateTime, n.ArchivedAt?.UtcDateTime)));
            await db.SaveChangesAsync(token);
            await transaction.CommitAsync(token);
        }, cancellationToken);
    }

    private async Task ValidateAsync(WorkspaceBackup backup, CancellationToken cancellationToken)
    {
        if (backup.Format != WorkspaceBackup.FormatName || backup.Version != WorkspaceBackup.CurrentVersion)
            throw Invalid("Выберите резервную копию MiniNote в формате JSON версии 1.");
        if (backup.Notebooks is null || backup.Tags is null || backup.Notes is null)
            throw Invalid("В файле должны быть списки блокнотов, тегов и заметок.");

        var notebooks = new HashSet<Guid>();
        foreach (var notebook in backup.Notebooks)
            if (notebook is null || notebook.Id == Guid.Empty || !notebooks.Add(notebook.Id)
                || !IsName(notebook.Name, Notebook.MaxNameLength) || notebook.SortPosition <= 0)
                throw Invalid("Проверьте идентификаторы, названия и порядок блокнотов.");
        if (!notebooks.Contains(Notebook.PersonalId))
            throw Invalid("В копии отсутствует блокнот по умолчанию.");

        if (backup.Templates is { } templates)
        {
            var templateIds = new HashSet<Guid>();
            foreach (var template in templates)
            {
                if (template is null || template.Id == Guid.Empty || !templateIds.Add(template.Id)
                    || !IsName(template.Title, Note.MaxTitleLength) || template.Content is null
                    || template.Content.Length > Note.MaxContentLength || template.Content.Contains('\0'))
                    throw Invalid("В копии есть некорректный шаблон или дубли идентификаторов шаблонов.");
            }
        }

        var tags = new HashSet<Guid>();
        var tagNames = new HashSet<string>(StringComparer.Ordinal);
        foreach (var tag in backup.Tags)
            if (tag is null || tag.Id == Guid.Empty || !tags.Add(tag.Id) || !IsName(tag.Name, Tag.MaxNameLength)
                || !tagNames.Add(tag.Name.ToUpperInvariant()))
                throw Invalid("В копии есть некорректные теги или дубли тегов.");

        var notes = new HashSet<Guid>();
        foreach (var note in backup.Notes)
        {
            if (note is null || note.Id == Guid.Empty || !notes.Add(note.Id) || !notebooks.Contains(note.NotebookId)
                || !IsName(note.Title, Note.MaxTitleLength) || note.Content is null
                || note.Content.Length > Note.MaxContentLength || note.Content.Contains('\0')
                || note.CreatedAt == default || note.UpdatedAt == default(DateTimeOffset) || note.SortPosition <= 0)
                throw Invalid("В копии есть некорректная заметка, дубли заметок или ссылка на неизвестный блокнот.");
            if (note.TagIds is null || note.TagIds.Any(id => !tags.Contains(id))
                || note.TagIds.Distinct().Count() != note.TagIds.Count)
                throw Invalid("В копии есть некорректные связи заметок и тегов.");
            if (note.CreationFingerprint is { } fingerprint
                && (fingerprint.Length != 64 || fingerprint.Any(character => !char.IsAsciiHexDigitUpper(character))))
                throw Invalid("В копии есть некорректная контрольная сумма запроса создания заметки.");
        }

        if (backup.Notes.Count < 2) return;
        var notebookIds = backup.Notes.Select(n => n.NotebookId).ToArray();
        var titles = backup.Notes.Select(n => n.Title).ToArray();
        var duplicateTitles = await db.Database.SqlQuery<bool>($"""
            SELECT EXISTS (
                SELECT 1 FROM unnest({notebookIds}::uuid[], {titles}::text[]) AS item(notebook_id, title)
                GROUP BY item.notebook_id, lower(item.title) HAVING count(*) > 1
            ) AS "Value"
            """).SingleAsync(cancellationToken);
        if (duplicateTitles) throw Invalid("В одном блокноте встречаются заметки с одинаковым заголовком.");
    }

    private static bool IsName(string? value, int max) =>
        !string.IsNullOrWhiteSpace(value) && value.Length <= max && value == value.Trim() && !value.Contains('\0');

    private static DomainValidationException Invalid(string message) => new("backup", message);
}
