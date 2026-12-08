using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using MiniNote.Domain.Entities;

namespace MiniNote.Infrastructure.Persistence.Configurations;

public sealed class NoteConfiguration : IEntityTypeConfiguration<Note>
{
    public void Configure(EntityTypeBuilder<Note> builder)
    {
        builder.HasKey(note => note.Id);
        builder.Property(note => note.Id).ValueGeneratedNever();
        builder.Property(note => note.Title).HasMaxLength(Note.MaxTitleLength).IsRequired();
        builder.Property(note => note.Content).HasMaxLength(Note.MaxContentLength).IsRequired();
        builder.Property(note => note.CreatedAt).HasColumnType("timestamp with time zone");
        builder.Property(note => note.UpdatedAt).HasColumnType("timestamp with time zone");
        builder.Property(note => note.DeletedAt).HasColumnType("timestamp with time zone");
        builder.Property(note => note.ArchivedAt).HasColumnType("timestamp with time zone");
        builder.Property(note => note.Version).IsConcurrencyToken();
        builder.Property(note => note.CreationFingerprint).HasMaxLength(64);
        builder.Property(note => note.LastUpdateFingerprint).HasMaxLength(64);
        builder.HasIndex(note => new { note.CreatedAt, note.Id });
        builder.HasOne(note => note.Notebook).WithMany().HasForeignKey(note => note.NotebookId)
            .OnDelete(DeleteBehavior.Restrict);
        builder.HasMany(note => note.Tags).WithMany().UsingEntity("NoteTags");
    }
}
