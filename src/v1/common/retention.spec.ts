import {
  RETENTION_DEFAULT_DAYS,
  retentionCutoff,
  retentionDays,
  retentionPolicy,
} from './retention';

describe('retention policy constants', () => {
  it('defaults are 1/7/30/90/90/30 days', () => {
    expect(RETENTION_DEFAULT_DAYS).toEqual({
      staging: 1,
      originals: 7,
      processed: 30,
      designs: 90,
      documents: 90,
      backups: 30,
    });
    expect(retentionPolicy({} as NodeJS.ProcessEnv)).toEqual({
      unit: 'days',
      stagingDays: 1,
      originalsDays: 7,
      processedDays: 30,
      sheetsDays: 30,
      thumbnailsDays: 30,
      designsDays: 90,
      documentsDays: 90,
      backupsDays: 30,
    });
  });

  it('env overrides win; invalid values fall back to defaults', () => {
    const env = {
      RETENTION_ORIGINAL_DAYS: '14',
      RETENTION_PROCESSED_DAYS: 'not-a-number',
      RETENTION_DESIGN_DAYS: '-5',
    } as unknown as NodeJS.ProcessEnv;
    expect(retentionDays('originals', env)).toBe(14);
    expect(retentionDays('processed', env)).toBe(30);
    expect(retentionDays('designs', env)).toBe(90);
    expect(retentionPolicy(env).originalsDays).toBe(14);
  });

  it('cutoff is now minus the window', () => {
    const now = new Date('2026-12-18T00:00:00.000Z');
    expect(
      retentionCutoff('originals', now, {} as NodeJS.ProcessEnv).toISOString(),
    ).toBe('2026-12-11T00:00:00.000Z');
    expect(
      retentionCutoff('documents', now, {} as NodeJS.ProcessEnv).toISOString(),
    ).toBe('2026-09-19T00:00:00.000Z');
  });
});
