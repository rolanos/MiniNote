using MiniNote.Domain.Exceptions;

namespace MiniNote.Domain.Entities;

public sealed class Note
{
    public const int MaxTitleLength = 200;
    public const int MaxContentLength = 2_610_000;
    public const string DefaultTitle = "Без названия";

    public Guid Id { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string Content { get; private set; } = string.Empty;
    public Guid NotebookId { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }
    public DateTime? DeletedAt { get; private set; }
    public DateTime? ArchivedAt { get; private set; }
    public bool IsPinned { get; private set; }
    public int? SortPosition { get; private set; }
    public long Version { get; private set; }
    public string? CreationFingerprint { get; private set; }
    public string? LastUpdateFingerprint { get; private set; }
    public Notebook Notebook { get; private set; } = null!;
    public List<Tag> Tags { get; } = [];

    private Note() { }

    internal static Note FromBackup(Guid id, string title, string content, DateTime createdAt, DateTime? deletedAt,
        int? sortPosition, long version, Notebook notebook, IEnumerable<Tag> tags, string? creationFingerprint,
        bool isPinned = false, DateTime? updatedAt = null, DateTime? archivedAt = null)
    {
        var note = Create(id, title, content, createdAt, notebook.Id);
        note.MoveTo(notebook);
        note.SetDeletedAt(deletedAt);
        note.SortPosition = sortPosition;
        note.IsPinned = isPinned;
        note.UpdatedAt = ToUtcMicroseconds(updatedAt ?? note.CreatedAt);
        note.SetArchivedAt(archivedAt);
        note.Version = version;
        note.Tags.AddRange(tags);
        note.RememberCreationFingerprint(creationFingerprint);
        return note;
    }

    public static Note Create(Guid id, string? title, string? content, DateTime utcNow, Guid notebookId)
    {
        if (id == Guid.Empty)
            throw new DomainValidationException("id", "Идентификатор запроса не может быть пустым.");
        var note = new Note
        {
            Id = id,
            NotebookId = notebookId,
            CreatedAt = ToUtcMicroseconds(utcNow),
            UpdatedAt = ToUtcMicroseconds(utcNow)
        };
        note.UpdateContent(title, content);
        return note;
    }

    public void UpdateContent(string? title, string? content)
    {
        if (title?.Length > MaxTitleLength)
            throw new DomainValidationException("title", $"Заголовок не должен превышать {MaxTitleLength} символов.");
        if (content?.Length > MaxContentLength)
            throw new DomainValidationException("content", $"Текст не должен превышать {MaxContentLength} символов.");

        Title = string.IsNullOrWhiteSpace(title) ? DefaultTitle : title.Trim();
        Content = content ?? string.Empty;
    }

    public void RememberCreationFingerprint(string? fingerprint) => CreationFingerprint ??= fingerprint;

    public void MoveTo(Notebook notebook)
    {
        Notebook = notebook;
        NotebookId = notebook.Id;
    }

    public void SetDeletedAt(DateTime? utcDate) => DeletedAt = utcDate.HasValue ? ToUtcMicroseconds(utcDate.Value) : null;

    public void SetPinned(bool pinned) => IsPinned = pinned;

    public void SetArchivedAt(DateTime? utcDate) => ArchivedAt = utcDate.HasValue ? ToUtcMicroseconds(utcDate.Value) : null;

    public void RecordSave(string? updateFingerprint, DateTime utcNow)
    {
        Version++;
        UpdatedAt = ToUtcMicroseconds(utcNow);
        LastUpdateFingerprint = updateFingerprint;
    }

    // Match PostgreSQL precision so a write response equals subsequent reads and retries.
    private static DateTime ToUtcMicroseconds(DateTime value) => new(value.Ticks / 10 * 10, DateTimeKind.Utc);

    public static string NumberedTitle(string title, int number)
    {
        var suffix = FormattableString.Invariant($" ({number})");
        var length = Math.Min(title.Length, MaxTitleLength - suffix.Length);
        if (length > 0 && char.IsHighSurrogate(title[length - 1]))
            length--;
        return title[..length].TrimEnd() + suffix;
    }
}
