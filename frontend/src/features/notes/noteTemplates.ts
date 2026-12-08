import type { NoteDraft } from '../../api/notes';

export const noteTemplates = [
  {
    title: 'План дня',
    content: 'Приоритеты дня\n- [ ] Главное дело\n- [ ] Важная задача\n- [ ] Время для себя\n\nИтоги дня:\n',
  },
  {
    title: 'Встреча',
    content: 'Дата и время:\nУчастники:\n\nПовестка:\n\nРешения:\n\nСледующие шаги\n- [ ] Задача после встречи',
  },
  {
    title: 'Покупки',
    content: '- [ ] Хлеб\n- [ ] Молоко\n- [ ] Овощи',
  },
] as const satisfies readonly NoteDraft[];
