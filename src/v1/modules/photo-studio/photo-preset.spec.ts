import 'reflect-metadata';

jest.mock('@prisma/client', () => ({
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE', PLAIN: 'PLAIN' },
}));

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreatePhotoJobDto } from './dto/create-photo-job.dto';
import { resolvePhotoOrderSettings } from './studio-pricing';

const pipeOptions = { whitelist: true, forbidNonWhitelisted: true };

describe('photo-studio FE contract (preset/photoType/backdropStyle/paper)', () => {
  it('accepts the exact multipart fields the FE sends, copyCount coerced', async () => {
    // Multipart values all arrive as strings.
    const dto = plainToInstance(CreatePhotoJobDto, {
      kioskId: 'kiosk-1',
      phone: '01712345678',
      preset: 'stamp',
      photoType: 'single',
      bgColor: '#FFFFFF',
      backdropStyle: 'gradient_blue',
      suitType: 'none',
      copyCount: '3',
      paper: 'auto',
    });
    const errors = await validate(dto, pipeOptions);
    expect(errors).toEqual([]);
    expect(dto.copyCount).toBe(3);
  });

  it('rejects unknown preset/backdrop/paper values', async () => {
    const dto = plainToInstance(CreatePhotoJobDto, {
      kioskId: 'kiosk-1',
      preset: 'hologram',
      backdropStyle: 'neon',
      paper: 'A3',
    });
    const errors = await validate(dto, pipeOptions);
    expect(errors.map((e) => e.property).sort()).toEqual([
      'backdropStyle',
      'paper',
      'preset',
    ]);
  });

  it('maps preset to persisted columns + agent settings', () => {
    expect(
      resolvePhotoOrderSettings({
        preset: 'stamp',
        photoType: 'single',
        backdropStyle: 'gradient_blue',
        paper: 'auto',
      }),
    ).toEqual({
      preset: 'stamp',
      photoType: 'single',
      backdropStyle: 'gradient_blue',
      paper: 'auto',
      sheetSize: '4R',
      photoCategory: 'stamp',
      layoutPreset: 'stamp',
      govtPreset: 'stamp',
    });
    const frame = resolvePhotoOrderSettings({ preset: 'frame_8x10', paper: 'auto' });
    expect(frame.sheetSize).toBe('8x10');
    expect(frame.layoutPreset).toBe('full_bleed');
    expect(frame.photoType).toBe('family');
    const visa = resolvePhotoOrderSettings({ preset: 'us_visa' });
    expect(visa.photoCategory).toBe('visa_us');
  });

  it('explicit paper wins over sheetSize; legacy fields still work', () => {
    expect(
      resolvePhotoOrderSettings({ preset: 'passport', paper: '5R', sheetSize: '4R' })
        .sheetSize,
    ).toBe('5R');
    const legacy = resolvePhotoOrderSettings({
      govtPreset: 'brta',
      layoutPreset: '8_passport',
      photoCategory: 'passport',
      sheetSize: '4R',
    });
    expect(legacy.govtPreset).toBe('brta');
    expect(legacy.layoutPreset).toBe('8_passport');
    expect(legacy.preset).toBeNull();
  });
});
