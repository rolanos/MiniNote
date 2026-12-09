using Microsoft.AspNetCore.Mvc;
using MiniNote.Domain.Entities;
using MiniNote.Infrastructure.Persistence;

namespace MiniNote.Api.Controllers;

[ApiController]
[Route("api/templates")]
public sealed class TemplatesController(NoteTemplates templates) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<NoteTemplate>>> List(CancellationToken cancellationToken) =>
        Ok(await templates.ListAsync(cancellationToken));

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<NoteTemplate>> Save(Guid id, CancellationToken cancellationToken)
    {
        var template = await templates.SaveFromNoteAsync(id, cancellationToken);
        return template is null
            ? NotFound(new ProblemDetails { Status = StatusCodes.Status404NotFound, Title = "Активная заметка не найдена." })
            : Ok(template);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        await templates.DeleteAsync(id, cancellationToken);
        return NoContent();
    }
}
