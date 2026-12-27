import { loadPrintOptions, printOptionsFrom, printRefusal } from './print-options';

const laser = {
  supportsColor: false,
  paperSizes: ['A4', 'LEGAL'],
  capabilities: { supportsDuplex: true },
  role: null,
};
const photo = {
  supportsColor: true,
  paperSizes: ['A4', 'PHOTO_4X6'],
  capabilities: { supportsDuplex: false },
  role: null,
};

const ids = (printers: any[]) => printOptionsFrom(printers)!.papers.map((p) => p.id);
const paper = (printers: any[], id: string) =>
  printOptionsFrom(printers)!.papers.find((p) => p.id === id)!;

describe('what a shop can print', () => {
  it('knows nothing about a shop that never reported a printer', () => {
    expect(printOptionsFrom([])).toBeNull();
    expect(printRefusal(null, 'A3', true, true)).toBeNull();
  });

  it('a black and white laser offers no colour and no photo paper', () => {
    expect(ids([laser])).toEqual(['A4', 'LEGAL']);
    expect(paper([laser], 'A4')).toEqual(
      { id: 'A4', color: false, duplex: true, colorDuplex: false });
  });

  it('a photo printer adds colour and the photo size', () => {
    expect(ids([laser, photo])).toEqual(['A4', 'LEGAL', '4R', '5R', '6R', '8R']);
    expect(paper([laser, photo], 'A4').color).toBe(true);
    expect(paper([laser, photo], 'LEGAL').color).toBe(false);
  });

  it('offers two sides only from a printer able to do that job', () => {
    expect(paper([laser, photo], 'A4').duplex).toBe(true);
    expect(paper([laser, photo], 'A4').colorDuplex).toBe(false);
  });

  it('follows the printer the admin assigned to a kind of job', () => {
    const plain = { ...laser, capabilities: {}, role: 'bw' };
    expect(paper([plain, laser], 'A4').duplex).toBe(false);
  });

  it('prints a small photo on a bigger sheet, but never a bigger document', () => {
    const inkjet = { supportsColor: true, paperSizes: ['A4'], capabilities: {} };
    expect(ids([inkjet])).toEqual(['A4', '4R', '5R', '6R', '8R']);
  });

  it('treats a printer with no paper list as able to take any size', () => {
    const unknown = { supportsColor: true, paperSizes: [], capabilities: {} };
    expect(ids([unknown])).toHaveLength(9);
  });

  it('says why a choice is refused', () => {
    const options = printOptionsFrom([laser]);
    expect(printRefusal(options, 'A3', false, false)).toContain('A3');
    expect(printRefusal(options, 'A4', true, false)).toContain('রঙিন');
    expect(printRefusal(options, 'A4', false, true)).toBeNull();
    expect(printRefusal(printOptionsFrom([photo]), 'A4', false, true)).toContain('দুই পাশে');
  });

  it('does not stop sales when the printer list cannot be read', async () => {
    const prisma = { printer: { findMany: jest.fn().mockRejectedValue(new Error('down')) } };
    await expect(loadPrintOptions(prisma, 'kiosk-row')).resolves.toBeNull();
  });
});
