using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MiniNote.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class NoteTemplates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "NoteTemplates",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Content = table.Column<string>(type: "character varying(2610000)", maxLength: 2610000, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_NoteTemplates", x => x.Id);
                });

            migrationBuilder.InsertData(
                table: "NoteTemplates",
                columns: new[] { "Id", "Title", "Content" },
                values: new object[,]
                {
                    { new Guid("00000000-0000-0000-0000-000000000001"), "План дня",
                        "Приоритеты дня\n- [ ] Главное дело\n- [ ] Важная задача\n- [ ] Время для себя\n\nИтоги дня:\n" },
                    { new Guid("00000000-0000-0000-0000-000000000002"), "Встреча",
                        "Дата и время:\nУчастники:\n\nПовестка:\n\nРешения:\n\nСледующие шаги\n- [ ] Задача после встречи" },
                    { new Guid("00000000-0000-0000-0000-000000000003"), "Покупки",
                        "- [ ] Хлеб\n- [ ] Молоко\n- [ ] Овощи" }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "NoteTemplates");
        }
    }
}
