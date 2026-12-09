using Microsoft.EntityFrameworkCore;
using MiniNote.Domain.Entities;

namespace MiniNote.Infrastructure.Persistence;

public sealed class NoteTemplates(NotesDbContext db)
{
    public async Task<IReadOnlyList<NoteTemplate>> ListAsync(CancellationToken cancellationToken) =>
        await db.NoteTemplates.AsNoTracking().OrderBy(template => template.Id).ToListAsync(cancellationToken);

    public async Task<NoteTemplate?> SaveFromNoteAsync(Guid noteId, CancellationToken cancellationToken)
    {
        var template = await db.Notes.AsNoTracking()
            .Where(note => note.Id == noteId && note.DeletedAt == null && note.ArchivedAt == null)
            .Select(note => new NoteTemplate(note.Id, note.Title, note.Content))
            .SingleOrDefaultAsync(cancellationToken);
        if (template is null) return null;

        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "NoteTemplates" ("Id", "Title", "Content")
            VALUES ({template.Id}, {template.Title}, {template.Content})
            ON CONFLICT ("Id") DO UPDATE SET "Title" = EXCLUDED."Title", "Content" = EXCLUDED."Content"
            """, cancellationToken);
        return template;
    }

    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken) =>
        await db.NoteTemplates.Where(template => template.Id == id).ExecuteDeleteAsync(cancellationToken);
}
