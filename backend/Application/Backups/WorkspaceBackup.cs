using System.Text.Json.Serialization;
using MiniNote.Domain.Entities;

namespace MiniNote.Application.Backups;

public sealed record WorkspaceBackup
{
    public const string FormatName = "mininote";
    public const int CurrentVersion = 1;
    public const long MaxBytes = 64 * 1024 * 1024;

    public required string Format { get; init; }
    public required int Version { get; init; }
    public required IReadOnlyList<BackupNotebook> Notebooks { get; init; }
    public required IReadOnlyList<BackupTag> Tags { get; init; }
    public required IReadOnlyList<BackupNote> Notes { get; init; }
    public IReadOnlyList<NoteTemplate>? Templates { get; init; }
}

public sealed record BackupNotebook(Guid Id, string Name, int? SortPosition);
public sealed record BackupTag(Guid Id, string Name);
public sealed record BackupNote(Guid Id, Guid NotebookId, string Title, string Content, DateTimeOffset CreatedAt,
    DateTimeOffset? DeletedAt, int? SortPosition, IReadOnlyList<Guid> TagIds,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? CreationFingerprint = null,
    bool IsPinned = false, DateTimeOffset? UpdatedAt = null, DateTimeOffset? ArchivedAt = null);

public sealed record BackupPreview(int Version, int Notebooks, int Tags, int ActiveNotes, int TrashedNotes,
    int ArchivedNotes, int? Templates);
