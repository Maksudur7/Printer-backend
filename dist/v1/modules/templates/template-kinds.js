"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEMPLATE_KINDS = exports.PICKS_SHOWN = void 0;
exports.kindWhere = kindWhere;
exports.kindPicks = kindPicks;
exports.PICKS_SHOWN = 6;
const styled = (prefix, styles) => styles.map((style) => `${prefix}-{l}-${style}`);
const OFFICE = ['corporate-royal', 'classic-emerald', 'modern-emerald', 'minimal-teal', 'bold-royal', 'classic-maroon'];
const design = (sub, styles) => ({
    category: 'design',
    subs: [sub],
    picks: styled(`design-${sub}`, styles),
});
const application = (subs, picks) => ({
    category: 'application',
    subs,
    picks: picks.map((p) => `application-${p}`),
});
const plain = (subs) => subs.map((s) => `${s}-{l}-classic-standard`);
const LEAVE = ['leave-sick', 'leave-casual', 'leave-earned', 'leave-maternity', 'early-release', 'absent-fine-waiver'];
const SCHOOL = ['admission', 'transfer-certificate', 'character-certificate', 'scholarship', 'tuition-fee-waiver', 'duplicate-marksheet'];
const BANK = ['bank-account-open', 'bank-statement', 'bank-cheque-book', 'loan-personal'];
const PAPERS = ['nid-correction', 'birth-certificate-correction', 'name-correction', 'passport', 'voter-transfer', 'address-change'];
exports.TEMPLATE_KINDS = {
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
function kindWhere(kind) {
    return {
        category: kind.category,
        ...(kind.subs ? { subcategory: { in: kind.subs } } : {}),
        ...(kind.except ? { subcategory: { notIn: kind.except } } : {}),
    };
}
function kindPicks(kind, language) {
    return kind.picks.map((slug) => slug.replace('{l}', language));
}
//# sourceMappingURL=template-kinds.js.map