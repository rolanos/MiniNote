using Microsoft.EntityFrameworkCore;
using MiniNote.Domain.Entities;

namespace MiniNote.Infrastructure.Persistence;

public sealed class NotesDbContext(DbContextOptions<NotesDbContext> options) : DbContext(options)
{
    public DbSet<Note> Notes => Set<Note>();
    public DbSet<Notebook> Notebooks => Set<Notebook>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<NoteTemplate> NoteTemplates => Set<NoteTemplate>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(NotesDbContext).Assembly);
        var templates = modelBuilder.Entity<NoteTemplate>();
        templates.Property(template => template.Id).ValueGeneratedNever();
        templates.Property(template => template.Title).HasMaxLength(Note.MaxTitleLength);
        templates.Property(template => template.Content).HasMaxLength(Note.MaxContentLength);
    }
}
