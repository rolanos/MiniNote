using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MiniNote.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ArchiveNotes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "ArchivedAt",
                table: "Notes",
                type: "timestamp with time zone",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ArchivedAt",
                table: "Notes");
        }
    }
}
