/**
 * What a customer comes in for ("a leave application"), rather than how the
 * library is filed. Each kind shows six designs first, so nobody has to
 * choose from thousands; the first one is what we suggest to newcomers.
 *
 * Designs an admin stars come before these. `{l}` is the language.
 */
export interface TemplateKind {
  category: string;
  /** Left out: the whole category, minus `except`. */
  subs?: string[];
  except?: string[];
  picks: string[];
}

export const PICKS_SHOWN = 6;

const styled = (prefix: string, styles: string[]) =>
  styles.map((style) => `${prefix}-{l}-${style}`);

// Mostly white first: cheap to print and easy to read on any shop printer.
const OFFICE = ['corporate-royal', 'classic-emerald', 'modern-emerald', 'minimal-teal', 'bold-royal', 'classic-maroon'];

const design = (sub: string, styles: string[]): TemplateKind => ({
  category: 'design',
  subs: [sub],
  picks: styled(`design-${sub}`, styles),
});
const application = (subs: string[], picks: string[]): TemplateKind => ({
  category: 'application',
  subs,
  picks: picks.map((p) => `application-${p}`),
});
const plain = (subs: string[]) => subs.map((s) => `${s}-{l}-classic-standard`);

const LEAVE = ['leave-sick', 'leave-casual', 'leave-earned', 'leave-maternity', 'early-release', 'absent-fine-waiver'];
const SCHOOL = ['admission', 'transfer-certificate', 'character-certificate', 'scholarship', 'tuition-fee-waiver', 'duplicate-marksheet'];
const BANK = ['bank-account-open', 'bank-statement', 'bank-cheque-book', 'loan-personal'];
const PAPERS = ['nid-correction', 'birth-certificate-correction', 'name-correction', 'passport', 'voter-transfer', 'address-change'];

export const TEMPLATE_KINDS: Record<string, TemplateKind> = {
  cv: {
    category: 'cv',
    except: ['marriage-biodata'],
    picks: [
      'cv-private-job-{l}-modern-skills-first',
      'cv-fresher-{l}-modern-education-first',
      'cv-govt-job-{l}-formal-education-first',
      'cv-private-job-{l}-classic-experience-first',
      'cv-garments-{l}-classic-experience-first',
      'cv-it-software-{l}-minimal-skills-first',
    ],
  },
  'job-application': application(['job'], styled('job', [
    'classic-standard', 'modern-standard', 'formal-detailed', 'minimal-standard', 'classic-detailed', 'modern-detailed',
  ])),
  leave: application(LEAVE, plain(LEAVE)),
  biodata: {
    category: 'cv',
    subs: ['marriage-biodata'],
    picks: styled('cv-marriage-biodata', [
      'modern-education-first', 'classic-education-first', 'formal-education-first',
      'minimal-education-first', 'modern-skills-first', 'classic-experience-first',
    ]),
  },
  school: application([...SCHOOL, 'hostel-seat', 'exam-recheck'], plain(SCHOOL)),
  bank: application(BANK, [...plain(BANK), 'bank-account-open-{l}-modern-standard', 'bank-statement-{l}-formal-standard']),
  papers: application([...PAPERS, 'union-parishad-certificate', 'police-clearance'], plain(PAPERS)),
  rent: {
    category: 'legal',
    subs: ['rent-residential', 'rent-commercial', 'sublet'],
    picks: [
      ...plain(['rent-residential', 'rent-commercial', 'sublet']),
      'rent-residential-{l}-formal-detailed', 'rent-commercial-{l}-formal-detailed', 'rent-residential-{l}-modern-standard',
    ].map((p) => `legal-${p}`),
  },
  'visiting-card': design('visiting-card', OFFICE),
  'student-id': design('id-card-student', OFFICE),
  'office-id': design('id-card-office', OFFICE),
  wedding: design('invitation-wedding', [
    'islamic-maroon', 'classic-emerald', 'festive-royal', 'modern-maroon', 'islamic-emerald', 'minimal-maroon',
  ]),
  'cash-memo': design('cash-memo', OFFICE),
  certificate: {
    category: 'design',
    subs: ['certificate-achievement', 'certificate-course'],
    picks: [
      ...styled('design-certificate-course', ['classic-maroon', 'corporate-royal', 'islamic-emerald']),
      ...styled('design-certificate-achievement', ['classic-royal', 'modern-emerald', 'minimal-teal']),
    ],
  },
  leaflet: {
    category: 'design',
    subs: ['leaflet-shop', 'leaflet-coaching', 'poster-event', 'poster-coaching'],
    picks: [
      ...styled('design-leaflet-shop', ['bold-royal', 'festive-maroon']),
      ...styled('design-leaflet-coaching', ['modern-emerald', 'corporate-teal']),
      ...styled('design-poster-event', ['festive-royal', 'islamic-emerald']),
    ],
  },
  banner: {
    category: 'design',
    subs: ['banner-shop-opening', 'banner-eid', 'banner-admission', 'banner-waaz-mahfil', 'shop-signboard'],
    picks: [
      ...styled('design-banner-shop-opening', ['festive-maroon', 'bold-royal']),
      ...styled('design-banner-admission', ['modern-emerald']),
      ...styled('design-banner-eid', ['islamic-emerald']),
      ...styled('design-banner-waaz-mahfil', ['islamic-emerald']),
      ...styled('design-shop-signboard', ['bold-royal']),
    ],
  },
};

export function kindWhere(kind: TemplateKind): Record<string, unknown> {
  return {
    category: kind.category,
    ...(kind.subs ? { subcategory: { in: kind.subs } } : {}),
    ...(kind.except ? { subcategory: { notIn: kind.except } } : {}),
  };
}

export function kindPicks(kind: TemplateKind, language: string): string[] {
  return kind.picks.map((slug) => slug.replace('{l}', language));
}
