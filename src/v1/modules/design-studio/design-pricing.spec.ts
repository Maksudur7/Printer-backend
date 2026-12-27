import {
  designTotal, designMinQuantity, designSheets,
  normalizeDesignPaper, normalizeDocumentPaper, templateTotal,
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

describe('template library pricing (admin panel prices by template type)', () => {
  // Deliberately unlike the seed defaults: the amounts must come from here.
  const config = {
    designPrices: {
      VISITING_CARD: 3, ID_CARD_STUDENT: 41, ID_CARD_OFFICE: 42, BANNER: 310,
      POSTER: 110, LEAFLET: 6, WEDDING_CARD: 31, MILAD_CARD: 11,
      CASH_MEMO: 7, INVOICE: 8,
    },
    documentPrices: {
      CV_RESUME: 51, BIODATA: 52, LEGAL_DEED: 201, AFFIDAVIT: 151,
      GENERAL_TYPING: 33, GOVT_FORM: 53,
    },
  };

  it.each([
    ['design', 'visiting-card', 3],
    ['design', 'id-card-student', 41],
    ['design', 'id-card-office', 42],
    ['design', 'id-card-member', 42],
    // Banners print on A3, so the admin base is doubled (as Settings shows).
    ['design', 'shop-signboard', 620],
    ['design', 'banner-eid', 620],
    ['design', 'poster-event', 110],
    ['design', 'leaflet-shop', 6],
    ['design', 'invitation-wedding', 31],
    ['design', 'invitation-milad', 11],
    ['design', 'cash-memo', 7],
    ['design', 'invoice', 8],
    ['design', 'letterhead', 33],
    ['cv', 'accountant', 51],
    ['cv', 'marriage-biodata', 52],
    ['legal', 'affidavit-age', 151],
    ['legal', 'deed-gift', 201],
    ['application', 'passport', 33],
    ['letter', 'anything', 33],
    ['official', 'notice', 33],
  ])('%s/%s charges %d per black-and-white copy', (category, subcategory, price) => {
    expect(templateTotal({ category, subcategory }, 2, false, config)).toEqual({
      unitPrice: price,
      copyCount: 2,
      totalAmount: price * 2,
    });
  });

  it('design prices are the same in colour; document prices keep the colour rate', () => {
    expect(templateTotal({ category: 'design', subcategory: 'visiting-card' }, 1, true, config).totalAmount).toBe(3);
    expect(templateTotal({ category: 'cv', subcategory: 'general' }, 1, true, config).totalAmount).toBe(76.5);
  });
});
