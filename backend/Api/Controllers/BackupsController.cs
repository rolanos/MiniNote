using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Unicode;
using Microsoft.AspNetCore.Mvc;
using MiniNote.Application.Backups;
using MiniNote.Infrastructure.Persistence;

namespace MiniNote.Api.Controllers;

[ApiController]
[Route("api/backups")]
public sealed class BackupsController(WorkspaceBackups backups, TimeProvider clock) : ControllerBase
{
    private static readonly JsonSerializerOptions ExportOptions = new(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.Create(UnicodeRanges.All),
        WriteIndented = true
    };

    [HttpGet]
    public async Task<IActionResult> Export(CancellationToken cancellationToken)
    {
        var backup = await backups.ExportAsync(cancellationToken);
        var json = JsonSerializer.SerializeToUtf8Bytes(backup, ExportOptions);
        if (json.LongLength > WorkspaceBackup.MaxBytes)
            return Problem(title: "Резервная копия превышает ограничение в 64 МБ.", statusCode: 413);
        Response.Headers.CacheControl = "no-store";
        return File(json, "application/json", $"MiniNote-{clock.GetUtcNow():yyyy-MM-dd-HHmmss}.json");
    }

    [HttpPost("preview")]
    [Consumes("application/json")]
    [RequestSizeLimit(WorkspaceBackup.MaxBytes)]
    public async Task<ActionResult<BackupPreview>> Preview(WorkspaceBackup backup, CancellationToken cancellationToken) =>
        Ok(await backups.PreviewAsync(backup, cancellationToken));

    [HttpPost("import")]
    [Consumes("application/json")]
    [RequestSizeLimit(WorkspaceBackup.MaxBytes)]
    public async Task<IActionResult> Import(WorkspaceBackup backup, CancellationToken cancellationToken)
    {
        await backups.ImportAsync(backup, cancellationToken);
        return NoContent();
    }
}
