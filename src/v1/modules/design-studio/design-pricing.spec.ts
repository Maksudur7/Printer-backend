import {
  designTotal, designMinQuantity, designSheets,
  normalizeDesignPaper, normalizeDocumentPaper,
} from './design-pricing';
import { toStorageAbsolutePath } from '../../common/utils/path.util';

describe('wave3 design/document pricing + paper', () => {
  it('frontend card dimensions normalize to the rendered sheet', () => {
    expect(normalizeDesignPaper('VISITING_CARD', '3.5" × 2"')).toBe('A4');
    expect(normalizeDesignPaper('ID_CARD_STUDENT', '2.125" × 3.37"')).toBe('CR80');
    expect(normalizeDesignPaper('BANNER', '8ft')).toBe('A3');
    expect(normalizeDesignPaper('POSTER', 'a3')).toBe('A3');
    expect(normalizeDesignPaper('POSTER', '../../etc')).toBe('A4');
    expect(normalizeDocumentPaper('Legal')).toBe('LEGAL');
    expect(normalizeDocumentPaper('tabloid')).toBe('A4');
  });

  it('minimum quantities match catalog', () => {
    expect(designMinQuantity('VISITING_CARD')).toBe(100);
    expect(designMinQuantity('CASH_MEMO')).toBe(50);
    expect(designMinQuantity('ID_CARD_STUDENT')).toBe(1);
    expect(designTotal('VISITING_CARD', 100).totalAmount).toBe(250);
  });

  it('visiting cards print sheets, not card count', () => {
    expect(designSheets('VISITING_CARD', 100)).toBe(10);
    expect(designSheets('VISITING_CARD', 101)).toBe(11);
    expect(designSheets('ID_CARD_STUDENT', 3)).toBe(3);
  });

  it('storage path cannot escape uploads/', () => {
    expect(() => toStorageAbsolutePath('uploads/../../etc/passwd')).toThrow();
    expect(toStorageAbsolutePath('uploads/designs/a.pdf')).toContain('uploads');
  });
});
