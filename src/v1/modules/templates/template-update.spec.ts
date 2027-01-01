import { ValidationPipe } from '@nestjs/common';
import { UpdateTemplateDto } from './dto/template.dto';
import { TemplatesService } from './templates.service';

describe('TemplatesService.update with a partial request', () => {
  const saved = {
    id: 't1',
    slug: 'notice',
    category: 'application',
    subcategory: 'school',
    title: 'Notice',
    language: 'bn',
    fields: [{ key: 'name', label: 'Name', type: 'text' }],
    body: '<p>Hello {{name}}, welcome.</p>',
    active: false,
    version: 1,
  };

  // Same settings as main.ts: the service receives a DTO instance.
  const asRequest = (body: Record<string, unknown>) =>
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }).transform(body, { type: 'body', metatype: UpdateTemplateDto });

  it.each([{ active: true }, { title: 'New title' }])(
    'keeps the other fields when only %o is sent',
    async (change) => {
      const update = jest.fn().mockResolvedValue({});
      const service = new TemplatesService({
        template: {
          findUnique: jest.fn().mockResolvedValue(saved),
          update,
        },
      } as never);

      await service.update('t1', await asRequest(change));

      const { id, ...kept } = saved;
      expect(update.mock.calls[0][0].data).toEqual(
        expect.objectContaining({ ...kept, ...change, version: 2 }),
      );
      expect(update.mock.calls[0][0].where).toEqual({ id });
    },
  );
});
