#!/usr/bin/env node
// Generates prisma/seeds/templates.json — the built-in SmartPrint template
// library (4000+ templates) from a purpose x language x style x variant
// matrix. Every template is a distinct slug/title/body combination with a
// real professional body (Bangla or English), a field schema whose keys
// match the {{placeholders}} in the body, and exact print specs.
// Design templates carry real visual layouts (gradients, SVG shapes,
// typography, colour themes) at exact print sizes — not plain text boxes.
//
// Usage: node scripts/generate-templates.mjs [--out path]
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.indexOf('--out');
const OUT = outArg > -1 ? resolve(process.argv[outArg + 1]) : resolve(root, 'prisma/seeds/templates.json');

// ---------------------------------------------------------------- field bank
// key: [labelEn, labelBn, type, required, placeholderEn, placeholderBn]
const F = {
  full_name: ['Full name', 'পূর্ণ নাম', 'text', true, 'Md. Ariful Islam', 'মোঃ আরিফুল ইসলাম'],
  father_name: ["Father's name", 'পিতার নাম', 'text', true, 'Md. Abdul Karim', 'মোঃ আব্দুল করিম'],
  mother_name: ["Mother's name", 'মাতার নাম', 'text', false, 'Fatema Begum', 'ফাতেমা বেগম'],
  date_of_birth: ['Date of birth', 'জন্ম তারিখ', 'date', false, '', ''],
  nid_number: ['NID number', 'জাতীয় পরিচয়পত্র নম্বর', 'text', false, '1990xxxxxxxxx', '১৯৯০xxxxxxxxx'],
  phone: ['Mobile number', 'মোবাইল নম্বর', 'tel', true, '01XXXXXXXXX', '০১XXXXXXXXX'],
  email: ['Email', 'ইমেইল', 'email', false, 'name@example.com', 'name@example.com'],
  present_address: ['Present address', 'বর্তমান ঠিকানা', 'textarea', true, 'House 12, Road 5, Mirpur, Dhaka-1216', 'বাসা ১২, রোড ৫, মিরপুর, ঢাকা-১২১৬'],
  permanent_address: ['Permanent address', 'স্থায়ী ঠিকানা', 'textarea', false, 'Village, Post, Upazila, District', 'গ্রাম, ডাকঘর, উপজেলা, জেলা'],
  date: ['Date', 'তারিখ', 'date', true, '', ''],
  recipient_name: ['Recipient name / designation', 'প্রাপকের নাম / পদবী', 'text', true, 'The Manager', 'ব্যবস্থাপক'],
  organization: ['Organisation / institution', 'প্রতিষ্ঠানের নাম', 'text', true, 'ABC Company Ltd.', 'এবিসি কোম্পানি লিমিটেড'],
  organization_address: ['Organisation address', 'প্রতিষ্ঠানের ঠিকানা', 'textarea', false, 'Motijheel, Dhaka-1000', 'মতিঝিল, ঢাকা-১০০০'],
  position: ['Position / post', 'পদ / পদবী', 'text', true, 'Assistant Officer', 'সহকারী কর্মকর্তা'],
  department: ['Department', 'বিভাগ', 'text', false, 'Administration', 'প্রশাসন'],
  employee_id: ['Employee ID', 'কর্মচারী আইডি', 'text', false, 'EMP-1024', 'EMP-1024'],
  joining_date: ['Joining date', 'যোগদানের তারিখ', 'date', false, '', ''],
  salary: ['Salary / amount (BDT)', 'বেতন / টাকার পরিমাণ (টাকা)', 'number', false, '35000', '৩৫০০০'],
  amount_words: ['Amount in words', 'কথায় টাকার পরিমাণ', 'text', false, 'One thousand two hundred fifty taka only', 'এক হাজার দুইশত পঞ্চাশ টাকা মাত্র'],
  reason: ['Reason / details', 'কারণ / বিবরণ', 'textarea', true, 'Write the reason clearly', 'কারণটি স্পষ্টভাবে লিখুন'],
  from_date: ['From date', 'শুরুর তারিখ', 'date', false, '', ''],
  to_date: ['To date', 'শেষ তারিখ', 'date', false, '', ''],
  reference_no: ['Reference / memo no.', 'স্মারক / সূত্র নং', 'text', false, 'HR/2026/145', 'এইচআর/২০২৬/১৪৫'],
  account_no: ['Account number', 'হিসাব নম্বর', 'text', false, '2050xxxxxxxxx', '২০৫০xxxxxxxxx'],
  bank_name: ['Bank & branch', 'ব্যাংক ও শাখা', 'text', false, 'Islami Bank, Mirpur Branch', 'ইসলামী ব্যাংক, মিরপুর শাখা'],
  student_name: ['Student name', 'শিক্ষার্থীর নাম', 'text', true, 'Nusrat Jahan', 'নুসরাত জাহান'],
  class_name: ['Class', 'শ্রেণি', 'text', false, 'Class Nine', 'নবম শ্রেণি'],
  roll_no: ['Roll / ID no.', 'রোল / আইডি নং', 'text', false, '24', '২৪'],
  school_name: ['School / college name', 'স্কুল / কলেজের নাম', 'text', false, 'Mirpur Bangla High School', 'মিরপুর বাংলা উচ্চ বিদ্যালয়'],
  guardian_name: ['Guardian name', 'অভিভাবকের নাম', 'text', false, 'Md. Salim Uddin', 'মোঃ সেলিম উদ্দিন'],
  exam_name: ['Examination', 'পরীক্ষার নাম', 'text', false, 'SSC Examination 2026', 'এসএসসি পরীক্ষা ২০২৬'],
  certificate_no: ['Certificate no.', 'সনদ নং', 'text', false, 'CERT-2026-051', 'সনদ-২০২৬-০৫১'],
  union_name: ['Union / ward', 'ইউনিয়ন / ওয়ার্ড', 'text', false, 'Charpara Union, Ward 4', 'চরপাড়া ইউনিয়ন, ওয়ার্ড ৪'],
  village: ['Village / area', 'গ্রাম / এলাকা', 'text', false, 'Charpara', 'চরপাড়া'],
  upazila: ['Upazila', 'উপজেলা', 'text', false, 'Sadar', 'সদর'],
  district: ['District', 'জেলা', 'text', false, 'Mymensingh', 'ময়মনসিংহ'],
  holding_no: ['Holding / meter no.', 'হোল্ডিং / মিটার নং', 'text', false, 'H-4521', 'H-৪৫২১'],
  lost_item: ['Lost item / incident details', 'হারানো জিনিস / ঘটনার বিবরণ', 'textarea', false, 'National ID card lost on the way to market', 'বাজারে যাওয়ার পথে জাতীয় পরিচয়পত্র হারিয়েছে'],
  police_station: ['Police station', 'থানা', 'text', false, 'Mirpur Model Thana', 'মিরপুর মডেল থানা'],
  trade_name: ['Business / trade name', 'ব্যবসা প্রতিষ্ঠানের নাম', 'text', false, 'Rahim General Store', 'রহিম জেনারেল স্টোর'],
  licence_no: ['Licence no.', 'লাইসেন্স নং', 'text', false, 'TRAD/DNCC/012345/2026', 'TRAD/DNCC/০১২৩৪৫/২০২৬'],
  loan_purpose: ['Loan purpose', 'ঋণের উদ্দেশ্য', 'text', false, 'Business expansion', 'ব্যবসা সম্প্রসারণ'],
  instalment: ['Monthly instalment (BDT)', 'মাসিক কিস্তি (টাকা)', 'number', false, '5500', '৫৫০০'],
  duration: ['Duration / period', 'মেয়াদ / সময়কাল', 'text', false, '12 months', '১২ মাস'],
  second_party: ['Second party name', 'দ্বিতীয় পক্ষের নাম', 'text', true, 'Md. Kamrul Hasan', 'মোঃ কামরুল হাসান'],
  second_party_address: ['Second party address', 'দ্বিতীয় পক্ষের ঠিকানা', 'textarea', false, 'Uttara, Dhaka-1230', 'উত্তরা, ঢাকা-১২৩০'],
  property_address: ['Property / flat address', 'সম্পত্তি / ফ্ল্যাটের ঠিকানা', 'textarea', false, 'Flat 7B, House 22, Dhanmondi, Dhaka', 'ফ্ল্যাট ৭বি, বাসা ২২, ধানমন্ডি, ঢাকা'],
  monthly_rent: ['Monthly rent (BDT)', 'মাসিক ভাড়া (টাকা)', 'number', false, '18000', '১৮০০০'],
  advance_amount: ['Advance / security (BDT)', 'অগ্রিম / জামানত (টাকা)', 'number', false, '36000', '৩৬০০০'],
  witness_1: ['Witness 1 (name & signature)', 'সাক্ষী ১ (নাম ও স্বাক্ষর)', 'text', false, 'Name, NID, signature', 'নাম, এনআইডি, স্বাক্ষর'],
  witness_2: ['Witness 2 (name & signature)', 'সাক্ষী ২ (নাম ও স্বাক্ষর)', 'text', false, 'Name, NID, signature', 'নাম, এনআইডি, স্বাক্ষর'],
  photo: ['Your photo (passport size)', 'আপনার ছবি (পাসপোর্ট সাইজ)', 'image', false, '', ''],
  objective: ['Career objective', 'ক্যারিয়ারের লক্ষ্য', 'textarea', true, 'Write your career objective in 2-3 lines', '২-৩ লাইনে আপনার লক্ষ্য লিখুন'],
  education: ['Education', 'শিক্ষাগত যোগ্যতা', 'textarea', true, 'Degree, institution, year, result — one per line', 'ডিগ্রি, প্রতিষ্ঠান, বছর, ফলাফল — প্রতি লাইনে একটি'],
  experience: ['Work experience', 'কাজের অভিজ্ঞতা', 'textarea', false, 'Post, organisation, period, duties — one per line', 'পদ, প্রতিষ্ঠান, সময়কাল, দায়িত্ব — প্রতি লাইনে একটি'],
  skills: ['Skills', 'দক্ষতা', 'textarea', true, 'List your key skills, comma separated', 'প্রধান দক্ষতাগুলো কমা দিয়ে লিখুন'],
  training: ['Training / courses', 'প্রশিক্ষণ / কোর্স', 'textarea', false, 'Course name, institute, year', 'কোর্সের নাম, ইনস্টিটিউট, বছর'],
  languages: ['Languages', 'ভাষা দক্ষতা', 'text', false, 'Bangla (native), English (working)', 'বাংলা (মাতৃভাষা), ইংরেজি (কাজের পর্যায়ে)'],
  religion: ['Religion', 'ধর্ম', 'text', false, 'Islam', 'ইসলাম'],
  marital_status: ['Marital status', 'বৈবাহিক অবস্থা', 'text', false, 'Unmarried', 'অবিবাহিত'],
  height: ['Height', 'উচ্চতা', 'text', false, "5'6\"", '৫ ফুট ৬ ইঞ্চি'],
  blood_group: ['Blood group', 'রক্তের গ্রুপ', 'text', false, 'B+', 'বি+'],
  occupation: ['Occupation', 'পেশা', 'text', false, 'Service holder', 'চাকরিজীবী'],
  family_details: ['Family details', 'পারিবারিক বিবরণ', 'textarea', false, 'Father, mother, siblings — occupation and details', 'বাবা, মা, ভাই-বোন — পেশা ও বিবরণ'],
  expected_salary: ['Expected salary (BDT)', 'প্রত্যাশিত বেতন (টাকা)', 'number', false, '40000', '৪০০০০'],
  driving_licence: ['Driving licence no.', 'ড্রাইভিং লাইসেন্স নং', 'text', false, 'DK-2024-xxxxxx', 'DK-২০২৪-xxxxxx'],
  vehicle_type: ['Vehicle type', 'যানবাহনের ধরন', 'text', false, 'Private car / microbus', 'প্রাইভেট কার / মাইক্রোবাস'],
  subject_taught: ['Subject', 'বিষয়', 'text', false, 'Mathematics', 'গণিত'],
  registration_no: ['Registration no.', 'রেজিস্ট্রেশন নং', 'text', false, 'BMDC-xxxxx', 'BMDC-xxxxx'],
  business_name: ['Business name', 'প্রতিষ্ঠানের নাম', 'text', true, 'Rahim Traders', 'রহিম ট্রেডার্স'],
  tagline: ['Tagline / slogan', 'স্লোগান', 'text', false, 'Quality you can trust', 'মানের নিশ্চয়তা, আস্থার ঠিকানা'],
  owner_name: ['Owner / contact person', 'মালিক / যোগাযোগের ব্যক্তি', 'text', false, 'Md. Rahim Uddin', 'মোঃ রহিম উদ্দিন'],
  business_address: ['Business address', 'প্রতিষ্ঠানের ঠিকানা', 'textarea', true, 'Shop 14, New Market, Dhaka-1205', 'দোকান ১৪, নিউ মার্কেট, ঢাকা-১২০৫'],
  headline: ['Headline', 'শিরোনাম', 'text', true, 'Grand Opening!', 'শুভ উদ্বোধন!'],
  sub_headline: ['Sub-headline / offer', 'উপ-শিরোনাম / অফার', 'text', false, 'Up to 30% discount on all items', 'সকল পণ্যে ৩০% পর্যন্ত ছাড়'],
  event_date: ['Event date & time', 'অনুষ্ঠানের তারিখ ও সময়', 'text', false, 'Friday, 10 January, 3:00 PM', 'শুক্রবার, ১০ জানুয়ারি, বিকাল ৩টা'],
  venue: ['Venue', 'স্থান', 'text', false, 'Community Centre, Mirpur', 'কমিউনিটি সেন্টার, মিরপুর'],
  items_table: ['Items (name — qty — price, one per line)', 'পণ্যের তালিকা (নাম — পরিমাণ — দাম, প্রতি লাইনে)', 'textarea', true, 'Rice 5kg — 1 — 380', 'চাল ৫ কেজি — ১ — ৩৮০'],
  total_amount: ['Total amount (BDT)', 'সর্বমোট টাকা', 'number', true, '1250', '১২৫০'],
  customer_name: ['Customer name', 'ক্রেতার নাম', 'text', false, 'Md. Selim Reza', 'মোঃ সেলিম রেজা'],
  invoice_no: ['Memo / invoice no.', 'মেমো / ইনভয়েস নং', 'text', false, 'INV-2026-001', 'INV-২০২৬-০০১'],
  services_list: ['Services / menu items (one per line)', 'সেবা / মেনু আইটেম (প্রতি লাইনে একটি)', 'textarea', true, 'Chicken biryani — 220', 'চিকেন বিরিয়ানি — ২২০'],
  course_name: ['Course name', 'কোর্সের নাম', 'text', false, 'Computer Office Application', 'কম্পিউটার অফিস অ্যাপ্লিকেশন'],
  bride_groom: ['Bride / groom name', 'কনে / বরের নাম', 'text', false, 'Arif & Nusrat', 'আরিফ ও নুসরাত'],
  host_name: ['Host name', 'আয়োজকের নাম', 'text', false, 'Md. Abdul Karim & family', 'মোঃ আব্দুল করিম ও পরিবার'],
  discount: ['Discount', 'ছাড়', 'text', false, '20% OFF', '২০% ছাড়'],
  validity: ['Valid until', 'মেয়াদ শেষ', 'text', false, '31 January 2026', '৩১ জানুয়ারি ২০২৬'],
  product_name: ['Product name', 'পণ্যের নাম', 'text', true, 'Pure Mustard Oil 1L', 'খাঁটি সরিষার তেল ১ লিটার'],
  price: ['Price (BDT)', 'দাম (টাকা)', 'number', false, '320', '৩২০'],
  year: ['Year', 'সাল', 'text', false, '2026', '২০২৬'],
  meeting_agenda: ['Agenda / decision', 'আলোচ্যসূচি / সিদ্ধান্ত', 'textarea', false, 'Write agenda points or decisions', 'আলোচ্যসূচি বা সিদ্ধান্ত লিখুন'],
  attendees: ['Attendees / members', 'উপস্থিত সদস্যবৃন্দ', 'textarea', false, 'Names and designations, one per line', 'নাম ও পদবী, প্রতি লাইনে একজন'],
  signatory_name: ['Signatory name', 'স্বাক্ষরকারীর নাম', 'text', true, 'Md. Mahmudul Hasan', 'মোঃ মাহমুদুল হাসান'],
  signatory_title: ['Signatory designation', 'স্বাক্ষরকারীর পদবী', 'text', false, 'Manager, Administration', 'ব্যবস্থাপক, প্রশাসন'],
};

function fieldsFor(lang, keys) {
  const seen = new Set();
  const out = [];
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const spec = F[key];
    if (!spec) throw new Error(`Unknown field key: ${key}`);
    const [labelEn, labelBn, type, required, phEn, phBn] = spec;
    out.push({
      key,
      label: lang === 'bn' ? labelBn : labelEn,
      type,
      required: !!required,
      placeholder: lang === 'bn' ? phBn : phEn,
    });
  }
  return out;
}

// ------------------------------------------------------------------- labels
const L = {
  en: {
    date: 'Date', subject: 'Subject', sir: 'Dear Sir/Madam,', faithfully: 'Yours faithfully,',
    sincerely: 'Yours sincerely,', signature: 'Signature', name: 'Name', address: 'Address',
    mobile: 'Mobile', enclosures: 'Enclosures', particulars: 'Particulars',
    applicationFor: 'Application for', to: 'To', from: 'From', ref: 'Ref',
    copyTo: 'Copy forwarded for information and necessary action to:',
    terms: 'Terms and conditions', witness: 'Witnesses', party1: 'First party', party2: 'Second party',
    objective: 'Career Objective', education: 'Educational Qualifications', experience: 'Work Experience',
    skills: 'Skills & Competencies', training: 'Training', personal: 'Personal Information',
    languages: 'Language Proficiency', declaration: 'Declaration',
    declarationText: 'I hereby declare that the information given above is true and correct to the best of my knowledge. If any information is found false, my candidature may be cancelled at any stage.',
    father: "Father's Name", mother: "Mother's Name", dob: 'Date of Birth', nid: 'National ID No.',
    religion: 'Religion', marital: 'Marital Status', blood: 'Blood Group', present: 'Present Address',
    permanent: 'Permanent Address', phone: 'Mobile', email: 'Email',
    detailedNote: 'Supporting documents are attached herewith for your kind verification. I shall be grateful if you consider this request favourably and inform me of the decision at the earliest convenience.',
    standardNote: 'I shall be highly grateful to you for your kind consideration in this regard.',
    legalDraft: 'This is a draft format. Please have it reviewed by a qualified advocate and executed on the required stamp paper before use.',
    total: 'Total', thankYou: 'Thank you for your business!',
    goodsNote: 'Goods once sold are not returnable except for manufacturing defects. Please check items at delivery.',
    pageNote: 'Printed with SmartPrint',
  },
  bn: {
    date: 'তারিখ', subject: 'বিষয়', sir: 'জনাব,', faithfully: 'বিনীত নিবেদক,',
    sincerely: 'বিনীত,', signature: 'স্বাক্ষর', name: 'নাম', address: 'ঠিকানা',
    mobile: 'মোবাইল', enclosures: 'সংযুক্তি', particulars: 'বিবরণ',
    applicationFor: 'আবেদনপত্র', to: 'বরাবর', from: 'প্রেরক', ref: 'সূত্র',
    copyTo: 'অনুলিপি: অবগতি ও প্রয়োজনীয় ব্যবস্থা গ্রহণের জন্য প্রেরণ করা হলো—',
    terms: 'শর্তাবলি', witness: 'সাক্ষীগণ', party1: 'প্রথম পক্ষ', party2: 'দ্বিতীয় পক্ষ',
    objective: 'ক্যারিয়ারের লক্ষ্য', education: 'শিক্ষাগত যোগ্যতা', experience: 'কাজের অভিজ্ঞতা',
    skills: 'দক্ষতা ও যোগ্যতা', training: 'প্রশিক্ষণ', personal: 'ব্যক্তিগত তথ্য',
    languages: 'ভাষা দক্ষতা', declaration: 'ঘোষণা',
    declarationText: 'আমি এতদ্বারা ঘোষণা করছি যে, উপরে প্রদত্ত সকল তথ্য আমার জ্ঞানমতে সত্য ও সঠিক। কোনো তথ্য মিথ্যা প্রমাণিত হলে যেকোনো পর্যায়ে আমার প্রার্থিতা বাতিল হতে পারে।',
    father: 'পিতার নাম', mother: 'মাতার নাম', dob: 'জন্ম তারিখ', nid: 'জাতীয় পরিচয়পত্র নং',
    religion: 'ধর্ম', marital: 'বৈবাহিক অবস্থা', blood: 'রক্তের গ্রুপ', present: 'বর্তমান ঠিকানা',
    permanent: 'স্থায়ী ঠিকানা', phone: 'মোবাইল', email: 'ইমেইল',
    detailedNote: 'যাচাইয়ের সুবিধার্থে প্রয়োজনীয় কাগজপত্র এতৎসঙ্গে সংযুক্ত করা হলো। অনুগ্রহপূর্বক আবেদনটি বিবেচনা করে সিদ্ধান্ত জানালে কৃতজ্ঞ থাকব।',
    standardNote: 'এ বিষয়ে আপনার সদয় বিবেচনার জন্য চিরকৃতজ্ঞ থাকব।',
    legalDraft: 'এটি একটি খসড়া ফরম্যাট। ব্যবহারের আগে অভিজ্ঞ আইনজীবী দ্বারা যাচাই করে প্রয়োজনীয় স্ট্যাম্পে সম্পাদন করুন।',
    total: 'সর্বমোট', thankYou: 'আমাদের কাছ থেকে কেনাকাটার জন্য ধন্যবাদ!',
    goodsNote: 'বিক্রীত পণ্য ফেরত নেওয়া হয় না (ত্রুটিপূর্ণ পণ্য ব্যতীত)। ডেলিভারির সময় পণ্য বুঝে নিন।',
    pageNote: 'স্মার্টপ্রিন্টে মুদ্রিত',
  },
};

// ------------------------------------------------------------ document styles
const DOC_STYLES = {
  classic: { en: 'Classic', bn: 'ক্লাসিক', css: (font) => `.tpl{font-family:${font},serif;color:#111;line-height:1.65;font-size:12pt}.tpl h1{text-align:center;font-size:16pt;text-decoration:underline;margin:0 0 14px}.tpl h2{font-size:12.5pt;margin:16px 0 6px;text-transform:uppercase;letter-spacing:.4px}.tpl table{width:100%;border-collapse:collapse;margin:8px 0}.tpl td,.tpl th{border:1px solid #444;padding:5px 8px;text-align:left;vertical-align:top}.tpl .subject{font-weight:bold;text-decoration:underline}.tpl .sign{margin-top:44px}.tpl .muted{color:#555;font-size:10pt}` },
  modern: { en: 'Modern', bn: 'আধুনিক', css: (font) => `.tpl{font-family:${font},sans-serif;color:#1f2937;line-height:1.6;font-size:11.5pt}.tpl h1{font-size:19pt;color:#0f5132;border-bottom:3px solid #0f5132;padding-bottom:8px;margin:0 0 14px}.tpl h2{font-size:12pt;color:#0f5132;margin:16px 0 6px}.tpl table{width:100%;border-collapse:collapse;margin:8px 0}.tpl td,.tpl th{border-bottom:1px solid #d1d5db;padding:6px 8px;text-align:left;vertical-align:top}.tpl th{background:#ecfdf5}.tpl .subject{font-weight:700;color:#0f5132}.tpl .sign{margin-top:44px}.tpl .muted{color:#6b7280;font-size:10pt}` },
  minimal: { en: 'Minimal', bn: 'মিনিমাল', css: (font) => `.tpl{font-family:${font},sans-serif;color:#222;line-height:1.7;font-size:11.5pt}.tpl h1{font-size:15pt;font-weight:600;letter-spacing:1px;text-transform:uppercase;margin:0 0 16px}.tpl h2{font-size:11.5pt;font-weight:700;margin:18px 0 4px}.tpl table{width:100%;border-collapse:collapse;margin:8px 0}.tpl td,.tpl th{padding:4px 6px;text-align:left;vertical-align:top}.tpl .subject{font-weight:600}.tpl .sign{margin-top:48px}.tpl .muted{color:#777;font-size:10pt}` },
  formal: { en: 'Formal', bn: 'আনুষ্ঠানিক', css: (font) => `.tpl{font-family:${font},serif;color:#000;line-height:1.75;font-size:12pt;border:1.5px solid #000;outline:3px double #000;outline-offset:4px;padding:26px 30px}.tpl h1{text-align:center;font-size:15pt;letter-spacing:1.5px;text-transform:uppercase;margin:0 0 14px}.tpl h2{font-size:12pt;margin:16px 0 6px;text-decoration:underline}.tpl table{width:100%;border-collapse:collapse;margin:8px 0}.tpl td,.tpl th{border:1px solid #000;padding:5px 8px;text-align:left;vertical-align:top}.tpl .subject{font-weight:bold}.tpl .sign{margin-top:48px}.tpl .muted{color:#444;font-size:10pt}` },
};
const VARIANTS = {
  standard: { en: 'Standard', bn: 'সাধারণ' },
  detailed: { en: 'Detailed', bn: 'বিস্তারিত' },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ph = (key) => `{{${key}}}`;
const nl2br = (key) => `<span style="white-space:pre-line">${ph(key)}</span>`;

function particularsTable(lang, keys) {
  if (!keys.length) return '';
  const rows = keys
    .map((k) => `<tr><th style="width:38%">${esc(F[k][lang === 'bn' ? 1 : 0])}</th><td>${nl2br(k)}</td></tr>`)
    .join('');
  return `<h2>${L[lang].particulars}</h2><table>${rows}</table>`;
}

function pageStyle(css, paper, orientation, margins, font) {
  const sizes = { A4: '210mm 297mm', Legal: '216mm 356mm', A5: '148mm 210mm', Letter: '216mm 279mm' };
  const size = sizes[paper] ? `${sizes[paper]}${orientation === 'landscape' ? ' landscape' : ''}` : 'auto';
  return `@page{size:${size};margin:${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm}body{font-family:${font},sans-serif;margin:0}${css}`;
}

// ===================================================================== CV
// [slug, titleEn, titleBn, objectiveEn, objectiveBn, skillsEn, skillsBn, extraFieldKeys]
const CV_PROFESSIONS = [
  ['govt-job', 'Government Job CV', 'সরকারি চাকরির সিভি', 'To serve in a government organisation with integrity, discipline and full compliance with official rules and procedures.', 'সততা, শৃঙ্খলা ও সরকারি বিধি-বিধান মেনে সরকারি প্রতিষ্ঠানে সেবা দেওয়া।', 'Bangla & English typing, MS Office, file management, official correspondence, e-GP basics', 'বাংলা ও ইংরেজি টাইপিং, এমএস অফিস, নথি ব্যবস্থাপনা, দাপ্তরিক চিঠিপত্র, ই-জিপি প্রাথমিক ধারণা', []],
  ['bank-job', 'Bank Job CV', 'ব্যাংক চাকরির সিভি', 'To build a career in banking by delivering accurate, compliant and customer-focused financial services.', 'নির্ভুল, নিয়মসম্মত ও গ্রাহককেন্দ্রিক আর্থিক সেবা দিয়ে ব্যাংকিংয়ে ক্যারিয়ার গড়া।', 'Core banking operations, cash handling, KYC & AML compliance, Excel reporting, customer service', 'কোর ব্যাংকিং অপারেশন, নগদ লেনদেন, KYC ও AML কমপ্লায়েন্স, এক্সেল রিপোর্টিং, গ্রাহক সেবা', []],
  ['private-job', 'Private Company Job CV', 'বেসরকারি কোম্পানির চাকরির সিভি', 'To contribute to organisational growth through disciplined work, quick learning and measurable results.', 'শৃঙ্খলাবদ্ধ কাজ, দ্রুত শেখা ও পরিমাপযোগ্য ফলাফলের মাধ্যমে প্রতিষ্ঠানের প্রবৃদ্ধিতে অবদান রাখা।', 'MS Office, email communication, teamwork, time management, reporting', 'এমএস অফিস, ইমেইল যোগাযোগ, দলগত কাজ, সময় ব্যবস্থাপনা, রিপোর্টিং', ['expected_salary']],
  ['garments', 'Garments / RMG Job CV', 'গার্মেন্টস চাকরির সিভি', 'To work in the ready-made garments sector ensuring production quality, line efficiency and buyer compliance.', 'উৎপাদনের মান, লাইন দক্ষতা ও বায়ার কমপ্লায়েন্স নিশ্চিত করে তৈরি পোশাক শিল্পে কাজ করা।', 'Sewing line supervision, quality inspection (AQL), production reporting, compliance documentation', 'সেলাই লাইন তদারকি, মান পরীক্ষা (AQL), উৎপাদন রিপোর্ট, কমপ্লায়েন্স নথি', []],
  ['teacher', 'Teacher CV', 'শিক্ষকের সিভি', 'To teach with patience and modern methods so that every student understands, participates and succeeds.', 'ধৈর্য ও আধুনিক পদ্ধতিতে পড়ানো, যাতে প্রতিটি শিক্ষার্থী বোঝে, অংশ নেয় ও সফল হয়।', 'Lesson planning, classroom management, exam evaluation, ICT in education, student counselling', 'পাঠ পরিকল্পনা, শ্রেণিকক্ষ ব্যবস্থাপনা, পরীক্ষা মূল্যায়ন, শিক্ষায় আইসিটি, শিক্ষার্থী পরামর্শ', ['subject_taught']],
  ['driver', 'Driver CV', 'ড্রাইভারের সিভি', 'To drive safely and responsibly, maintaining the vehicle properly and reaching every destination on time.', 'নিরাপদ ও দায়িত্বশীলভাবে গাড়ি চালানো, যানবাহনের যত্ন নেওয়া ও সময়মতো গন্তব্যে পৌঁছানো।', 'Defensive driving, Dhaka & highway routes, vehicle maintenance checks, logbook keeping', 'সতর্ক ড্রাইভিং, ঢাকা ও মহাসড়কের রুট, গাড়ির রক্ষণাবেক্ষণ পরীক্ষা, লগবুক সংরক্ষণ', ['driving_licence', 'vehicle_type']],
  ['nurse', 'Nurse CV', 'নার্সের সিভি', 'To provide compassionate, protocol-based nursing care and support doctors in patient recovery.', 'সহানুভূতিশীল ও প্রোটোকলভিত্তিক নার্সিং সেবা দেওয়া এবং রোগীর আরোগ্যে চিকিৎসককে সহায়তা করা।', 'Patient monitoring, IV & medication administration, wound care, infection control, shift handover', 'রোগী পর্যবেক্ষণ, আইভি ও ওষুধ প্রয়োগ, ক্ষতের যত্ন, সংক্রমণ নিয়ন্ত্রণ, শিফট হ্যান্ডওভার', ['registration_no']],
  ['engineer', 'Engineer CV', 'প্রকৌশলীর সিভি', 'To apply engineering knowledge in design, supervision and quality control for safe and cost-effective projects.', 'নিরাপদ ও সাশ্রয়ী প্রকল্পের জন্য নকশা, তদারকি ও মান নিয়ন্ত্রণে প্রকৌশল জ্ঞান প্রয়োগ করা।', 'AutoCAD, site supervision, BOQ & estimation, quality control, project reporting', 'অটোক্যাড, সাইট তদারকি, BOQ ও প্রাক্কলন, মান নিয়ন্ত্রণ, প্রকল্প রিপোর্ট', ['registration_no']],
  ['it-software', 'IT / Software CV', 'আইটি / সফটওয়্যার সিভি', 'To build reliable software and IT systems that solve real business problems with clean, maintainable code.', 'পরিষ্কার ও রক্ষণাবেক্ষণযোগ্য কোডে বাস্তব ব্যবসায়িক সমস্যার সমাধানে নির্ভরযোগ্য সফটওয়্যার তৈরি করা।', 'JavaScript/TypeScript, React, Node.js, SQL, Git, REST API, troubleshooting', 'জাভাস্ক্রিপ্ট/টাইপস্ক্রিপ্ট, রিঅ্যাক্ট, নোড.জেএস, SQL, গিট, REST API, সমস্যা সমাধান', []],
  ['sales-marketing', 'Sales & Marketing CV', 'সেলস ও মার্কেটিং সিভি', 'To achieve sales targets through strong customer relationships, market knowledge and disciplined follow-up.', 'শক্তিশালী গ্রাহক সম্পর্ক, বাজার জ্ঞান ও নিয়মিত ফলো-আপের মাধ্যমে বিক্রয় লক্ষ্য অর্জন করা।', 'Territory management, dealer handling, target achievement, market survey, CRM reporting', 'এলাকা ব্যবস্থাপনা, ডিলার পরিচালনা, লক্ষ্য অর্জন, বাজার জরিপ, CRM রিপোর্ট', ['expected_salary']],
  ['fresher', 'Fresher CV', 'নতুনদের (ফ্রেশার) সিভি', 'A motivated fresh graduate seeking an entry-level opportunity to learn quickly and contribute sincerely.', 'দ্রুত শিখে আন্তরিকভাবে অবদান রাখতে প্রবেশ-পর্যায়ের সুযোগ খুঁজছেন এমন উদ্যমী নতুন স্নাতক।', 'MS Office, internet & email, Bangla-English typing, presentation, teamwork', 'এমএস অফিস, ইন্টারনেট ও ইমেইল, বাংলা-ইংরেজি টাইপিং, উপস্থাপনা, দলগত কাজ', []],
  ['marriage-biodata', 'Marriage Biodata', 'বিবাহের বায়োডাটা', 'A respectful family introduction for marriage purposes, presented with complete and verified information.', 'বিবাহের উদ্দেশ্যে সম্পূর্ণ ও যাচাইকৃত তথ্যসহ সম্মানজনক পারিবারিক পরিচিতি।', 'Family-oriented, religious, well-mannered, responsible', 'পরিবারকেন্দ্রিক, ধার্মিক, ভদ্র, দায়িত্বশীল', ['height', 'occupation', 'family_details']],
  ['accountant', 'Accountant CV', 'হিসাবরক্ষকের সিভি', 'To maintain accurate books of accounts, VAT/TAX records and financial reports within deadlines.', 'সময়মতো নির্ভুল হিসাবের বই, ভ্যাট/ট্যাক্স নথি ও আর্থিক প্রতিবেদন সংরক্ষণ করা।', 'Tally/QuickBooks, VAT & TAX filing support, bank reconciliation, payroll, Excel', 'ট্যালি/কুইকবুকস, ভ্যাট ও ট্যাক্স ফাইলিং সহায়তা, ব্যাংক সমন্বয়, বেতন প্রস্তুতি, এক্সেল', []],
  ['pharmacist', 'Pharmacist CV', 'ফার্মাসিস্টের সিভি', 'To dispense medicine accurately and counsel patients on safe and correct use of drugs.', 'নির্ভুলভাবে ওষুধ সরবরাহ করা এবং নিরাপদ ও সঠিক ব্যবহারে রোগীকে পরামর্শ দেওয়া।', 'Prescription dispensing, drug storage & expiry control, inventory, patient counselling', 'প্রেসক্রিপশন অনুযায়ী ওষুধ দেওয়া, ওষুধ সংরক্ষণ ও মেয়াদ নিয়ন্ত্রণ, মজুদ ব্যবস্থাপনা, রোগী পরামর্শ', ['registration_no']],
  ['electrician', 'Electrician CV', 'ইলেকট্রিশিয়ানের সিভি', 'To install, repair and maintain electrical wiring and equipment safely as per standard practice.', 'মানসম্মত পদ্ধতিতে নিরাপদে বৈদ্যুতিক ওয়্যারিং ও সরঞ্জাম স্থাপন, মেরামত ও রক্ষণাবেক্ষণ করা।', 'House & industrial wiring, DB board work, motor connection, fault finding, safety practice', 'বাসা ও শিল্প ওয়্যারিং, ডিবি বোর্ডের কাজ, মোটর সংযোগ, ত্রুটি শনাক্তকরণ, নিরাপত্তা বিধি', []],
  ['mechanic', 'Mechanic CV', 'মেকানিকের সিভি', 'To diagnose and repair vehicles/machines efficiently, reducing downtime and maintenance cost.', 'দক্ষতার সঙ্গে যানবাহন/মেশিনের ত্রুটি নির্ণয় ও মেরামত করে ডাউনটাইম ও খরচ কমানো।', 'Engine overhaul support, brake & suspension, diagnostics, preventive maintenance', 'ইঞ্জিন ওভারহল সহায়তা, ব্রেক ও সাসপেনশন, ডায়াগনস্টিক, প্রতিরোধমূলক রক্ষণাবেক্ষণ', []],
  ['security-guard', 'Security Guard CV', 'নিরাপত্তাকর্মীর সিভি', 'To protect people and property through alert duty, proper checking and disciplined reporting.', 'সতর্ক দায়িত্ব, যথাযথ তল্লাশি ও শৃঙ্খলাবদ্ধ রিপোর্টিংয়ের মাধ্যমে মানুষ ও সম্পত্তির সুরক্ষা দেওয়া।', 'Gate control, visitor register, patrolling, CCTV monitoring, incident reporting', 'গেট নিয়ন্ত্রণ, দর্শনার্থী রেজিস্টার, টহল, সিসিটিভি পর্যবেক্ষণ, ঘটনা রিপোর্ট', ['height']],
  ['office-assistant', 'Office Assistant CV', 'অফিস সহকারীর সিভি', 'To support daily office work through organised filing, typing, photocopying and messenger duties.', 'সুশৃঙ্খল ফাইলিং, টাইপিং, ফটোকপি ও বার্তাবাহকের দায়িত্বে দৈনন্দিন অফিসের কাজে সহায়তা করা।', 'Filing & record keeping, Bangla typing, photocopy/scan, office errands', 'ফাইলিং ও রেকর্ড সংরক্ষণ, বাংলা টাইপিং, ফটোকপি/স্ক্যান, অফিসের বাইরের কাজ', []],
  ['data-entry', 'Data Entry Operator CV', 'ডাটা এন্ট্রি অপারেটরের সিভি', 'To enter and verify data fast and accurately, maintaining confidentiality and daily targets.', 'গোপনীয়তা ও দৈনিক লক্ষ্য বজায় রেখে দ্রুত ও নির্ভুলভাবে ডাটা এন্ট্রি ও যাচাই করা।', 'Typing 40+ WPM (Bangla & English), Excel, Google Sheets, data verification', 'টাইপিং ৪০+ WPM (বাংলা ও ইংরেজি), এক্সেল, গুগল শিট, ডাটা যাচাই', []],
  ['graphic-designer', 'Graphic Designer CV', 'গ্রাফিক ডিজাইনারের সিভি', 'To create print-ready designs — banners, cards, leaflets and social media creatives — that sell.', 'বিক্রি বাড়ায় এমন ছাপার উপযোগী ডিজাইন — ব্যানার, কার্ড, লিফলেট ও সোশ্যাল মিডিয়া ক্রিয়েটিভ — তৈরি করা।', 'Photoshop, Illustrator, print layout & CMYK, Bangla typography, social media design', 'ফটোশপ, ইলাস্ট্রেটর, প্রিন্ট লেআউট ও CMYK, বাংলা টাইপোগ্রাফি, সোশ্যাল মিডিয়া ডিজাইন', []],
  ['receptionist', 'Receptionist / Front Desk CV', 'রিসেপশনিস্টের সিভি', 'To welcome visitors warmly, manage calls and appointments, and keep the front desk organised.', 'আন্তরিকভাবে দর্শনার্থীদের স্বাগত জানানো, কল ও অ্যাপয়েন্টমেন্ট পরিচালনা এবং ফ্রন্ট ডেস্ক সুশৃঙ্খল রাখা।', 'Front desk management, PABX handling, appointment scheduling, MS Office', 'ফ্রন্ট ডেস্ক ব্যবস্থাপনা, PABX পরিচালনা, অ্যাপয়েন্টমেন্ট নির্ধারণ, এমএস অফিস', []],
  ['cook-chef', 'Cook / Chef CV', 'বাবুর্চি / শেফের সিভি', 'To prepare tasty, hygienic food on time, controlling wastage and maintaining kitchen discipline.', 'অপচয় নিয়ন্ত্রণ ও রান্নাঘরের শৃঙ্খলা বজায় রেখে সময়মতো সুস্বাদু ও স্বাস্থ্যসম্মত খাবার তৈরি করা।', 'Bangla, Chinese & fast-food items, hygiene practice, stock control, bulk cooking', 'বাংলা, চাইনিজ ও ফাস্টফুড আইটেম, স্বাস্থ্যবিধি, মজুদ নিয়ন্ত্রণ, বড় পরিমাণে রান্না', []],
  ['delivery-rider', 'Delivery Rider CV', 'ডেলিভারি রাইডারের সিভি', 'To deliver parcels safely and on time with polite customer handling and accurate cash collection.', 'ভদ্র গ্রাহক আচরণ ও নির্ভুল নগদ সংগ্রহসহ নিরাপদে ও সময়মতো পার্সেল পৌঁছে দেওয়া।', 'Dhaka area routes, smartphone & delivery apps, cash-on-delivery handling, safe riding', 'ঢাকার এলাকার রুট, স্মার্টফোন ও ডেলিভারি অ্যাপ, ক্যাশ-অন-ডেলিভারি পরিচালনা, নিরাপদ রাইডিং', ['driving_licence', 'vehicle_type']],
  ['construction-supervisor', 'Construction Supervisor CV', 'নির্মাণ সুপারভাইজারের সিভি', 'To supervise construction work ensuring drawing compliance, material quality and worker safety.', 'ড্রইং অনুযায়ী কাজ, উপকরণের মান ও শ্রমিক নিরাপত্তা নিশ্চিত করে নির্মাণকাজ তদারকি করা।', 'Drawing reading, labour management, material estimation, daily progress report, safety', 'ড্রইং পড়া, শ্রমিক ব্যবস্থাপনা, উপকরণ প্রাক্কলন, দৈনিক অগ্রগতি রিপোর্ট, নিরাপত্তা', []],
  ['ngo-worker', 'NGO / Development Worker CV', 'এনজিও কর্মীর সিভি', 'To work at field level for community development with proper reporting, mobilisation and accountability.', 'যথাযথ রিপোর্টিং, জনসম্পৃক্ততা ও জবাবদিহিতাসহ মাঠপর্যায়ে সমাজ উন্নয়নে কাজ করা।', 'Field survey & Kobo data collection, community mobilisation, report writing, safeguarding', 'মাঠ জরিপ ও কোবো ডাটা সংগ্রহ, জনসম্পৃক্ততা, প্রতিবেদন লেখা, সুরক্ষা নীতি', []],
  ['madrasa-teacher', 'Madrasa Teacher CV', 'মাদ্রাসা শিক্ষকের সিভি', 'To teach Quran, Hadith and Arabic with correct pronunciation and moral guidance for students.', 'সহিহ উচ্চারণে কুরআন, হাদিস ও আরবি শিক্ষা দেওয়া এবং শিক্ষার্থীদের নৈতিক দিকনির্দেশনা দেওয়া।', 'Quran with tajweed, Hadith & Fiqh, Arabic grammar, student tarbiyah', 'তাজউইদসহ কুরআন, হাদিস ও ফিকহ, আরবি ব্যাকরণ, শিক্ষার্থীদের তারবিয়াত', ['subject_taught']],
  ['tailor', 'Tailor / Sewing Operator CV', 'দর্জি / সেলাই অপারেটরের সিভি', 'To cut and sew garments to exact measurement with neat finishing and timely delivery.', 'সঠিক মাপে কেটে সুন্দর ফিনিশিংসহ সেলাই করা ও সময়মতো ডেলিভারি দেওয়া।', 'Cutting & stitching (men/women), measurement taking, machine operation, finishing', 'কাটিং ও সেলাই (পুরুষ/মহিলা), মাপ নেওয়া, মেশিন পরিচালনা, ফিনিশিং', []],
  ['plumber', 'Plumber CV', 'প্লাম্বারের সিভি', 'To install and repair water supply, sanitary and drainage lines without leakage and delay.', 'লিকেজ ও বিলম্ব ছাড়া পানি সরবরাহ, স্যানিটারি ও ড্রেনেজ লাইন স্থাপন ও মেরামত করা।', 'PPR/UPVC fitting, sanitary installation, leakage repair, water tank & pump work', 'PPR/UPVC ফিটিং, স্যানিটারি স্থাপন, লিকেজ মেরামত, পানির ট্যাংক ও পাম্পের কাজ', []],
  ['call-centre', 'Call Centre / Customer Support CV', 'কল সেন্টার / কাস্টমার সাপোর্ট সিভি', 'To resolve customer queries politely and quickly, maintaining service quality and call targets.', 'সেবার মান ও কল লক্ষ্য বজায় রেখে ভদ্রভাবে ও দ্রুত গ্রাহকের সমস্যার সমাধান করা।', 'Inbound/outbound calls, CRM tools, complaint handling, Bangla & English communication', 'ইনবাউন্ড/আউটবাউন্ড কল, CRM টুল, অভিযোগ পরিচালনা, বাংলা ও ইংরেজি যোগাযোগ', []],
  ['warehouse', 'Store / Warehouse Keeper CV', 'স্টোর / গুদাম রক্ষকের সিভি', 'To receive, store and issue goods with accurate stock records and zero pilferage.', 'নির্ভুল মজুদ রেকর্ডসহ পণ্য গ্রহণ, সংরক্ষণ ও সরবরাহ করা এবং চুরি রোধ করা।', 'Stock register & bin card, inventory software, goods receiving (GRN), monthly stock count', 'স্টক রেজিস্টার ও বিন কার্ড, ইনভেন্টরি সফটওয়্যার, পণ্য গ্রহণ (GRN), মাসিক মজুদ গণনা', []],
  ['lab-technician', 'Lab Technician CV', 'ল্যাব টেকনিশিয়ানের সিভি', 'To perform laboratory tests accurately following standard procedures and safety rules.', 'মানসম্মত পদ্ধতি ও নিরাপত্তা বিধি মেনে নির্ভুলভাবে ল্যাবরেটরি পরীক্ষা সম্পন্ন করা।', 'Sample collection, haematology & biochemistry basics, analyser operation, report entry', 'নমুনা সংগ্রহ, হেমাটোলজি ও বায়োকেমিস্ট্রি প্রাথমিক, অ্যানালাইজার পরিচালনা, রিপোর্ট এন্ট্রি', ['registration_no']],
  ['hr-admin', 'HR & Admin Officer CV', 'এইচআর ও অ্যাডমিন কর্মকর্তার সিভি', 'To manage recruitment, attendance, payroll support and office administration in compliance with labour law.', 'শ্রম আইন মেনে নিয়োগ, হাজিরা, বেতন সহায়তা ও অফিস প্রশাসন পরিচালনা করা।', 'Recruitment & onboarding, attendance & leave, Bangladesh Labour Act basics, office management', 'নিয়োগ ও অনবোর্ডিং, হাজিরা ও ছুটি, বাংলাদেশ শ্রম আইনের প্রাথমিক ধারণা, অফিস ব্যবস্থাপনা', []],
];
const CV_FOCUS = {
  'skills-first': { en: 'Skills-First', bn: 'দক্ষতা-প্রধান', order: ['skills', 'experience', 'education'] },
  'experience-first': { en: 'Experience-First', bn: 'অভিজ্ঞতা-প্রধান', order: ['experience', 'skills', 'education'] },
  'education-first': { en: 'Education-First', bn: 'শিক্ষা-প্রধান', order: ['education', 'experience', 'skills'] },
};

function buildCv(spec, lang, styleKey, focusKey) {
  const [slug, titleEn, titleBn, objEn, objBn, skillsEn, skillsBn, extra] = spec;
  const t = L[lang];
  const isBiodata = slug === 'marriage-biodata';
  const section = {
    skills: `<h2>${t.skills}</h2><p>${nl2br('skills')}</p>`,
    experience: `<h2>${t.experience}</h2><p>${nl2br('experience')}</p>`,
    education: `<h2>${t.education}</h2><p>${nl2br('education')}</p>`,
  };
  const personalRows = [
    [t.father, 'father_name'], [t.mother, 'mother_name'], [t.dob, 'date_of_birth'],
    [t.nid, 'nid_number'], [t.religion, 'religion'], [t.marital, 'marital_status'],
    [t.blood, 'blood_group'], [t.present, 'present_address'], [t.permanent, 'permanent_address'],
  ].map(([label, key]) => `<tr><th style="width:34%">${label}</th><td>${ph(key)}</td></tr>`).join('');
  const body = `<div class="tpl tpl-${styleKey}">
<img class="cv-photo" src="${ph('photo')}" alt=""/>
<h1>${ph('full_name')}</h1>
<p style="text-align:center" class="muted">${ph('present_address')} | ${t.phone}: ${ph('phone')} | ${t.email}: ${ph('email')}</p>
<h2>${t.objective}</h2><p>${nl2br('objective')}</p>
${CV_FOCUS[focusKey].order.map((s) => section[s]).join('\n')}
<h2>${t.training}</h2><p>${nl2br('training')}</p>
<h2>${t.languages}</h2><p>${ph('languages')}</p>
${particularsTable(lang, extra)}
<h2>${t.personal}</h2><table>${personalRows}</table>
${isBiodata ? '' : `<h2>${t.declaration}</h2><p>${t.declarationText}</p>`}
<p class="sign">${t.signature}: ______________________<br/>${ph('full_name')}<br/>${t.date}: ${ph('date')}</p>
</div>`;
  const keys = ['full_name', 'photo', 'present_address', 'phone', 'email', 'objective', 'skills', 'experience',
    'education', 'training', 'languages', ...extra, 'father_name', 'mother_name', 'date_of_birth',
    'nid_number', 'religion', 'marital_status', 'blood_group', 'permanent_address', 'date'];
  // Wording that suits the job, filled in for the customer to keep or change.
  // It used to be printed as it stood, claiming skills they may not have.
  const suggested = lang === 'bn' ? { objective: objBn, skills: skillsBn } : { objective: objEn, skills: skillsEn };
  return { body, keys, suggested, css: CV_PHOTO_CSS };
}
// No photo given: no empty box on the page.
const CV_PHOTO_CSS = '.tpl .cv-photo{float:right;width:35mm;height:45mm;object-fit:cover;margin:0 0 4mm 6mm}.tpl .cv-photo[src=""]{display:none}.tpl h1{display:flow-root}';

// ============================================================== APPLICATION
// [slug, titleEn, titleBn, bodySentenceEn, bodySentenceBn, extraFieldKeys]
const APPLICATIONS = [
  ['job', 'Job Application', 'চাকরির আবেদন', 'With due respect, I beg to state that I am a candidate for the post mentioned below and I believe my education and experience match your requirements. I shall perform my duties sincerely if selected.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত পদের জন্য আমি একজন প্রার্থী এবং আমার শিক্ষা ও অভিজ্ঞতা আপনার চাহিদার সঙ্গে সামঞ্জস্যপূর্ণ। নির্বাচিত হলে আন্তরিকভাবে দায়িত্ব পালন করব।', ['position', 'education', 'experience']],
  ['leave-sick', 'Sick Leave Application', 'অসুস্থতাজনিত ছুটির আবেদন', 'With due respect, I beg to state that I have been suffering from illness and the doctor has advised me complete rest. I therefore pray for sick leave for the period mentioned below.', 'সবিনয় নিবেদন এই যে, আমি অসুস্থতায় ভুগছি এবং চিকিৎসক আমাকে পূর্ণ বিশ্রামের পরামর্শ দিয়েছেন। অতএব নিম্নে উল্লিখিত সময়ের জন্য অসুস্থতাজনিত ছুটি মঞ্জুরের আবেদন করছি।', ['position', 'department', 'from_date', 'to_date']],
  ['leave-casual', 'Casual Leave Application', 'নৈমিত্তিক ছুটির আবেদন', 'With due respect, I beg to state that I need casual leave for urgent family work. My pending tasks have been handed over so that office work is not hampered.', 'সবিনয় নিবেদন এই যে, জরুরি পারিবারিক কাজের জন্য আমার নৈমিত্তিক ছুটি প্রয়োজন। দাপ্তরিক কাজে ব্যাঘাত না ঘটে সেজন্য চলমান কাজ হস্তান্তর করা হয়েছে।', ['position', 'department', 'from_date', 'to_date']],
  ['leave-maternity', 'Maternity Leave Application', 'মাতৃত্বকালীন ছুটির আবেদন', 'With due respect, I beg to state that I am expecting a child and apply for maternity leave as per government/company rules, supported by the medical certificate attached.', 'সবিনয় নিবেদন এই যে, আমি সন্তানসম্ভবা এবং সংযুক্ত চিকিৎসা সনদের ভিত্তিতে সরকারি/কোম্পানির বিধি অনুযায়ী মাতৃত্বকালীন ছুটির আবেদন করছি।', ['position', 'department', 'from_date', 'to_date']],
  ['leave-earned', 'Earned Leave Application', 'অর্জিত ছুটির আবেদন', 'With due respect, I beg to state that I have earned leave to my credit and wish to avail it for personal necessity during the period mentioned below.', 'সবিনয় নিবেদন এই যে, আমার হিসাবে অর্জিত ছুটি জমা আছে এবং ব্যক্তিগত প্রয়োজনে নিম্নে উল্লিখিত সময়ে তা ভোগ করতে চাই।', ['position', 'department', 'employee_id', 'from_date', 'to_date']],
  ['loan-personal', 'Personal Loan Application', 'ব্যক্তিগত ঋণের আবেদন', 'With due respect, I beg to apply for a personal loan for the purpose stated below. I undertake to repay the loan in regular monthly instalments as per your terms.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত উদ্দেশ্যে ব্যক্তিগত ঋণের জন্য আবেদন করছি। আপনার শর্ত অনুযায়ী নিয়মিত মাসিক কিস্তিতে ঋণ পরিশোধে অঙ্গীকার করছি।', ['salary', 'loan_purpose', 'instalment', 'duration', 'nid_number']],
  ['bank-account-open', 'Bank Account Opening Application', 'ব্যাংক হিসাব খোলার আবেদন', 'With due respect, I beg to state that I wish to open a savings/current account with your branch. My particulars and specimen signature are given below; please open the account after verification.', 'সবিনয় নিবেদন এই যে, আপনার শাখায় একটি সঞ্চয়ী/চলতি হিসাব খুলতে চাই। আমার বিবরণ ও নমুনা স্বাক্ষর নিম্নে দেওয়া হলো; যাচাই শেষে হিসাবটি খোলার অনুরোধ করছি।', ['father_name', 'mother_name', 'date_of_birth', 'nid_number', 'occupation']],
  ['bank-cheque-book', 'Cheque Book Requisition', 'চেক বইয়ের আবেদন', 'With due respect, I beg to state that my cheque book is almost finished. Please issue a new cheque book against my account mentioned below.', 'সবিনয় নিবেদন এই যে, আমার চেক বই প্রায় শেষ হয়ে গেছে। নিম্নে উল্লিখিত হিসাবের বিপরীতে নতুন একটি চেক বই ইস্যু করার অনুরোধ করছি।', ['account_no', 'bank_name']],
  ['bank-statement', 'Bank Statement Application', 'ব্যাংক স্টেটমেন্টের আবেদন', 'With due respect, I beg to request a certified statement of my account for the period mentioned below, required for official/visa purposes.', 'সবিনয় নিবেদন এই যে, দাপ্তরিক/ভিসা প্রয়োজনে নিম্নে উল্লিখিত সময়ের জন্য আমার হিসাবের প্রত্যয়িত স্টেটমেন্ট প্রদানের অনুরোধ করছি।', ['account_no', 'bank_name', 'from_date', 'to_date']],
  ['admission', 'Admission Application', 'ভর্তির আবেদন', 'With due respect, I beg to state that I wish to admit my child/myself to your institution in the class mentioned below. All required documents are attached herewith.', 'সবিনয় নিবেদন এই যে, আমার সন্তানকে/আমাকে নিম্নে উল্লিখিত শ্রেণিতে আপনার প্রতিষ্ঠানে ভর্তি করতে চাই। প্রয়োজনীয় সকল কাগজপত্র সংযুক্ত করা হলো।', ['student_name', 'class_name', 'school_name', 'guardian_name']],
  ['transfer-certificate', 'Transfer Certificate (TC) Application', 'ছাড়পত্রের (টিসি) আবেদন', 'With due respect, I beg to state that due to the reason below, my child needs a transfer certificate from your institution. All dues have been cleared.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত কারণে আমার সন্তানের আপনার প্রতিষ্ঠান থেকে ছাড়পত্র প্রয়োজন। সকল বকেয়া পরিশোধ করা হয়েছে।', ['student_name', 'class_name', 'roll_no', 'guardian_name']],
  ['character-certificate', 'Character Certificate Application', 'চারিত্রিক সনদের আবেদন', 'With due respect, I beg to state that I need a character certificate for job/admission purposes. I have always maintained good conduct and discipline.', 'সবিনয় নিবেদন এই যে, চাকরি/ভর্তির প্রয়োজনে আমার একটি চারিত্রিক সনদ প্রয়োজন। আমি সবসময় সদাচরণ ও শৃঙ্খলা বজায় রেখেছি।', ['father_name', 'village', 'union_name', 'upazila', 'district']],
  ['nid-correction', 'NID Correction Application', 'জাতীয় পরিচয়পত্র সংশোধনের আবেদন', 'With due respect, I beg to state that there is an error in my national identity card as described below. Supporting documents are attached; please correct the information.', 'সবিনয় নিবেদন এই যে, আমার জাতীয় পরিচয়পত্রে নিম্নে বর্ণিত ভুল রয়েছে। প্রমাণক কাগজপত্র সংযুক্ত করা হলো; তথ্য সংশোধনের অনুরোধ করছি।', ['nid_number', 'father_name', 'date_of_birth']],
  ['birth-certificate-correction', 'Birth Certificate Correction Application', 'জন্ম নিবন্ধন সংশোধনের আবেদন', 'With due respect, I beg to state that the birth registration certificate mentioned below contains an error. Please correct it on the basis of the attached documents.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত জন্ম নিবন্ধন সনদে ভুল রয়েছে। সংযুক্ত কাগজপত্রের ভিত্তিতে তা সংশোধনের অনুরোধ করছি।', ['certificate_no', 'father_name', 'mother_name', 'date_of_birth']],
  ['utility-electricity', 'New Electricity Connection Application', 'নতুন বিদ্যুৎ সংযোগের আবেদন', 'With due respect, I beg to apply for a new electricity connection for my house/shop mentioned below. I agree to abide by the rules of the authority.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত বাসা/দোকানের জন্য নতুন বিদ্যুৎ সংযোগের আবেদন করছি। কর্তৃপক্ষের বিধি মেনে চলতে সম্মত আছি।', ['holding_no', 'village', 'upazila', 'district']],
  ['utility-gas', 'Gas Connection Application', 'গ্যাস সংযোগের আবেদন', 'With due respect, I beg to apply for a domestic gas connection at the address below. Required documents and fees will be submitted as per your instruction.', 'সবিনয় নিবেদন এই যে, নিম্নের ঠিকানায় আবাসিক গ্যাস সংযোগের আবেদন করছি। আপনার নির্দেশনা অনুযায়ী কাগজপত্র ও ফি জমা দেওয়া হবে।', ['holding_no', 'nid_number']],
  ['utility-water', 'Water Connection Application', 'পানির সংযোগের আবেদন', 'With due respect, I beg to apply for a water supply connection for my holding mentioned below and request an early inspection.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত হোল্ডিংয়ের জন্য পানি সরবরাহ সংযোগের আবেদন করছি এবং দ্রুত পরিদর্শনের অনুরোধ জানাচ্ছি।', ['holding_no', 'village', 'district']],
  ['gd', 'General Diary (GD) Application', 'সাধারণ ডায়েরি (জিডি) আবেদন', 'With due respect, I beg to state the incident described below and request you to record a general diary and take necessary steps.', 'সবিনয় নিবেদন এই যে, নিম্নে বর্ণিত ঘটনাটি জানিয়ে একটি সাধারণ ডায়েরি লিপিবদ্ধ ও প্রয়োজনীয় ব্যবস্থা গ্রহণের অনুরোধ করছি।', ['lost_item', 'police_station', 'nid_number']],
  ['union-parishad-certificate', 'Union Parishad Certificate Application', 'ইউনিয়ন পরিষদ সনদের আবেদন', 'With due respect, I beg to state that I am a permanent resident of your union and need the certificate mentioned below for official purposes.', 'সবিনয় নিবেদন এই যে, আমি আপনার ইউনিয়নের স্থায়ী বাসিন্দা এবং দাপ্তরিক প্রয়োজনে নিম্নে উল্লিখিত সনদটি প্রয়োজন।', ['father_name', 'village', 'union_name', 'upazila', 'district']],
  ['resignation', 'Resignation Letter Application', 'পদত্যাগপত্র', 'With due respect, I beg to state that due to personal reasons I am unable to continue my service and hereby resign from my post with effect from the date below. I am grateful for the opportunity to work here.', 'সবিনয় নিবেদন এই যে, ব্যক্তিগত কারণে চাকরি চালিয়ে যাওয়া আমার পক্ষে সম্ভব নয়, তাই নিম্নের তারিখ থেকে পদত্যাগ করছি। এখানে কাজের সুযোগ দেওয়ার জন্য কৃতজ্ঞ।', ['position', 'department', 'employee_id', 'to_date']],
  ['transfer', 'Job Transfer Application', 'বদলির আবেদন', 'With due respect, I beg to state that I wish to be transferred to the place mentioned below for the reason stated. I shall be grateful if my request is considered.', 'সবিনয় নিবেদন এই যে, উল্লিখিত কারণে নিম্নের কর্মস্থলে বদলি হতে চাই। আমার আবেদন বিবেচনা করলে কৃতজ্ঞ থাকব।', ['position', 'department', 'employee_id']],
  ['promotion', 'Promotion Application', 'পদোন্নতির আবেদন', 'With due respect, I beg to state that I have been serving sincerely in my present post and believe I deserve promotion to the next grade based on my performance.', 'সবিনয় নিবেদন এই যে, বর্তমান পদে আন্তরিকভাবে দায়িত্ব পালন করছি এবং কর্মদক্ষতার ভিত্তিতে পরবর্তী গ্রেডে পদোন্নতির যোগ্য বলে মনে করি।', ['position', 'department', 'employee_id', 'joining_date']],
  ['increment', 'Salary Increment Application', 'বেতন বৃদ্ধির আবেদন', 'With due respect, I beg to state that considering my workload, experience and the rising cost of living, I request a reasonable increment of my salary.', 'সবিনয় নিবেদন এই যে, কাজের চাপ, অভিজ্ঞতা ও জীবনযাত্রার ব্যয় বৃদ্ধি বিবেচনায় আমার বেতন যুক্তিসঙ্গত পরিমাণে বৃদ্ধির অনুরোধ করছি।', ['position', 'department', 'salary']],
  ['salary-advance', 'Salary Advance Application', 'বেতন অগ্রিমের আবেদন', 'With due respect, I beg to apply for an advance against my salary for urgent family necessity, to be adjusted from my monthly salary in instalments.', 'সবিনয় নিবেদন এই যে, জরুরি পারিবারিক প্রয়োজনে বেতনের বিপরীতে অগ্রিমের আবেদন করছি, যা মাসিক বেতন থেকে কিস্তিতে সমন্বয় করা হবে।', ['position', 'salary', 'instalment']],
  ['refund', 'Refund Application', 'টাকা ফেরতের আবেদন', 'With due respect, I beg to state that I paid the amount below but the service/product was not received as committed. Please refund the amount to me.', 'সবিনয় নিবেদন এই যে, নিম্নের টাকা পরিশোধ করলেও প্রতিশ্রুত সেবা/পণ্য পাইনি। অনুগ্রহ করে টাকাটি ফেরত দেওয়ার অনুরোধ করছি।', ['salary', 'account_no', 'bank_name']],
  ['complaint', 'Complaint Application', 'অভিযোগপত্র', 'With due respect, I beg to draw your kind attention to the problem described below, which is causing suffering to me and the local people. Please take necessary action.', 'সবিনয় নিবেদন এই যে, নিম্নে বর্ণিত সমস্যাটির প্রতি আপনার সদয় দৃষ্টি আকর্ষণ করছি, যা আমার ও এলাকাবাসীর ভোগান্তির কারণ হচ্ছে। প্রয়োজনীয় ব্যবস্থা নেওয়ার অনুরোধ করছি।', ['village', 'union_name', 'upazila', 'district']],
  ['passport', 'Passport Application Forwarding', 'পাসপোর্টের আবেদনপত্র', 'With due respect, I beg to apply for an e-passport for travel purposes. My personal information is given below and all documents are attached.', 'সবিনয় নিবেদন এই যে, ভ্রমণের উদ্দেশ্যে ই-পাসপোর্টের জন্য আবেদন করছি। আমার ব্যক্তিগত তথ্য নিম্নে দেওয়া হলো এবং সকল কাগজপত্র সংযুক্ত আছে।', ['father_name', 'mother_name', 'date_of_birth', 'nid_number', 'occupation']],
  ['trade-licence', 'Trade Licence Application', 'ট্রেড লাইসেন্সের আবেদন', 'With due respect, I beg to apply for a trade licence / renewal of trade licence for my business mentioned below.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত ব্যবসার জন্য ট্রেড লাইসেন্স/ট্রেড লাইসেন্স নবায়নের আবেদন করছি।', ['trade_name', 'licence_no', 'nid_number']],
  ['scholarship', 'Scholarship Application', 'বৃত্তির আবেদন', 'With due respect, I beg to state that I am a meritorious student from a low-income family and apply for a scholarship to continue my studies.', 'সবিনয় নিবেদন এই যে, আমি স্বল্প আয়ের পরিবারের মেধাবী শিক্ষার্থী এবং পড়াশোনা চালিয়ে যেতে বৃত্তির জন্য আবেদন করছি।', ['student_name', 'class_name', 'school_name', 'guardian_name']],
  ['hostel-seat', 'Hostel Seat Application', 'হোস্টেল সিটের আবেদন', 'With due respect, I beg to state that I come from a distant area and need a seat in the hostel to continue my studies regularly.', 'সবিনয় নিবেদন এই যে, আমি দূরবর্তী এলাকা থেকে এসেছি এবং নিয়মিত পড়াশোনার জন্য হোস্টেলে একটি সিট প্রয়োজন।', ['student_name', 'class_name', 'roll_no', 'district']],
  ['exam-recheck', 'Answer Script Recheck Application', 'উত্তরপত্র পুনঃনিরীক্ষণের আবেদন', 'With due respect, I beg to state that I am not satisfied with my result in the subject below and request re-examination of my answer script as per rules.', 'সবিনয় নিবেদন এই যে, নিম্নের বিষয়ে আমার ফলাফলে সন্তুষ্ট নই এবং বিধি অনুযায়ী উত্তরপত্র পুনঃনিরীক্ষণের অনুরোধ করছি।', ['student_name', 'exam_name', 'roll_no', 'subject_taught']],
  ['duplicate-marksheet', 'Duplicate Marksheet Application', 'ডুপ্লিকেট মার্কশিটের আবেদন', 'With due respect, I beg to state that my original marksheet/certificate has been lost. Please issue a duplicate copy after necessary verification.', 'সবিনয় নিবেদন এই যে, আমার মূল মার্কশিট/সনদ হারিয়ে গেছে। প্রয়োজনীয় যাচাই শেষে ডুপ্লিকেট কপি প্রদানের অনুরোধ করছি।', ['student_name', 'exam_name', 'roll_no', 'school_name']],
  ['name-correction', 'Name Correction Application', 'নাম সংশোধনের আবেদন', 'With due respect, I beg to state that my name has been recorded incorrectly in the document below. Please correct it as per my NID/birth certificate attached.', 'সবিনয় নিবেদন এই যে, নিম্নের নথিতে আমার নাম ভুলভাবে লেখা হয়েছে। সংযুক্ত এনআইডি/জন্ম সনদ অনুযায়ী সংশোধনের অনুরোধ করছি।', ['nid_number', 'father_name', 'certificate_no']],
  ['address-change', 'Address Change Application', 'ঠিকানা পরিবর্তনের আবেদন', 'With due respect, I beg to state that I have shifted to a new address mentioned below. Please update my address in your records.', 'সবিনয় নিবেদন এই যে, আমি নিম্নে উল্লিখিত নতুন ঠিকানায় স্থানান্তরিত হয়েছি। আপনার নথিতে আমার ঠিকানা হালনাগাদ করার অনুরোধ করছি।', ['account_no', 'nid_number']],
  ['internet-connection', 'Internet Connection Application', 'ইন্টারনেট সংযোগের আবেদন', 'With due respect, I beg to apply for a broadband internet connection at my house/office mentioned below at the earliest possible time.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত বাসা/অফিসে যত দ্রুত সম্ভব ব্রডব্যান্ড ইন্টারনেট সংযোগের আবেদন করছি।', ['nid_number', 'occupation']],
  ['land-mutation', 'Land Mutation (Namjari) Application', 'জমি নামজারির আবেদন', 'With due respect, I beg to apply for mutation of the land described below in my name on the basis of the registered deed attached herewith.', 'সবিনয় নিবেদন এই যে, সংযুক্ত রেজিস্ট্রিকৃত দলিলের ভিত্তিতে নিম্নে বর্ণিত জমি আমার নামে নামজারির আবেদন করছি।', ['father_name', 'village', 'upazila', 'district', 'nid_number']],
  ['voter-transfer', 'Voter Area Transfer Application', 'ভোটার এলাকা স্থানান্তরের আবেদন', 'With due respect, I beg to state that I have permanently shifted to the area below and request transfer of my voter registration accordingly.', 'সবিনয় নিবেদন এই যে, আমি স্থায়ীভাবে নিম্নের এলাকায় বসবাস শুরু করেছি এবং সে অনুযায়ী ভোটার নিবন্ধন স্থানান্তরের অনুরোধ করছি।', ['nid_number', 'village', 'upazila', 'district']],
  ['police-clearance', 'Police Clearance Application', 'পুলিশ ক্লিয়ারেন্সের আবেদন', 'With due respect, I beg to apply for a police clearance certificate required for visa/job purposes. I have no criminal record.', 'সবিনয় নিবেদন এই যে, ভিসা/চাকরির প্রয়োজনে পুলিশ ক্লিয়ারেন্স সনদের আবেদন করছি। আমার বিরুদ্ধে কোনো ফৌজদারি মামলা নেই।', ['father_name', 'nid_number', 'police_station', 'district']],
  ['absent-fine-waiver', 'Fine Waiver Application (School)', 'জরিমানা মওকুফের আবেদন', 'With due respect, I beg to state that my child was absent from school for the reason below. Please waive the absence fine considering our financial condition.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত কারণে আমার সন্তান বিদ্যালয়ে অনুপস্থিত ছিল। আমাদের আর্থিক অবস্থা বিবেচনায় অনুপস্থিতির জরিমানা মওকুফের অনুরোধ করছি।', ['student_name', 'class_name', 'roll_no', 'from_date', 'to_date']],
  ['tuition-fee-waiver', 'Tuition Fee Waiver Application', 'বেতন মওকুফের আবেদন', 'With due respect, I beg to state that I belong to a poor family and cannot bear the full tuition fee. Please grant me a fee waiver / half-free studentship.', 'সবিনয় নিবেদন এই যে, আমি দরিদ্র পরিবারের সন্তান এবং পূর্ণ বেতন বহন করা আমার পক্ষে সম্ভব নয়। বেতন মওকুফ/অর্ধ-বেতনে পড়ার সুযোগ দেওয়ার অনুরোধ করছি।', ['student_name', 'class_name', 'roll_no', 'guardian_name']],
  ['road-repair', 'Road Repair Application', 'রাস্তা মেরামতের আবেদন', 'With due respect, I beg to state that the road mentioned below is badly damaged and people suffer greatly, especially in the rainy season. Please arrange repair work.', 'সবিনয় নিবেদন এই যে, নিম্নে উল্লিখিত রাস্তাটি মারাত্মকভাবে ক্ষতিগ্রস্ত এবং বিশেষ করে বর্ষাকালে মানুষের ভোগান্তি চরমে। মেরামতের ব্যবস্থা নেওয়ার অনুরোধ করছি।', ['village', 'union_name', 'upazila', 'district']],
  ['relief-assistance', 'Relief / Financial Assistance Application', 'ত্রাণ / আর্থিক সহায়তার আবেদন', 'With due respect, I beg to state that my family has been severely affected as described below and I humbly apply for relief/financial assistance.', 'সবিনয় নিবেদন এই যে, নিম্নে বর্ণিত ঘটনায় আমার পরিবার মারাত্মকভাবে ক্ষতিগ্রস্ত হয়েছে এবং বিনীতভাবে ত্রাণ/আর্থিক সহায়তার আবেদন করছি।', ['father_name', 'village', 'union_name', 'nid_number']],
  ['shop-rent-shop', 'Shop Allotment Application', 'দোকান বরাদ্দের আবেদন', 'With due respect, I beg to apply for allotment of a shop in your market/complex to run my business mentioned below, agreeing to all terms.', 'সবিনয় নিবেদন এই যে, সকল শর্ত মেনে নিম্নে উল্লিখিত ব্যবসা পরিচালনার জন্য আপনার মার্কেট/কমপ্লেক্সে একটি দোকান বরাদ্দের আবেদন করছি।', ['trade_name', 'licence_no', 'nid_number']],
  ['early-release', 'Early Release / Duty Relief Application', 'আগাম ছুটির আবেদন', 'With due respect, I beg to state that due to an urgent personal matter I need to leave office early today. My work for the day has been completed.', 'সবিনয় নিবেদন এই যে, জরুরি ব্যক্তিগত কাজে আজ আগেভাগে অফিস ত্যাগ করা প্রয়োজন। আজকের কাজ সম্পন্ন করা হয়েছে।', ['position', 'department', 'employee_id']],
];

function buildApplication(spec, lang, styleKey, variant) {
  const [slug, titleEn, titleBn, sentEn, sentBn, extra] = spec;
  const t = L[lang];
  const title = lang === 'bn' ? titleBn : titleEn;
  const enclosures = variant === 'detailed'
    ? `<h2>${t.enclosures}</h2><ol><li>${lang === 'bn' ? 'জাতীয় পরিচয়পত্রের ফটোকপি' : 'Photocopy of National ID card'}</li><li>${lang === 'bn' ? 'প্রাসঙ্গিক সনদ/কাগজপত্রের ফটোকপি' : 'Photocopies of relevant certificates/documents'}</li><li>${lang === 'bn' ? 'পাসপোর্ট সাইজের ছবি (প্রযোজ্য ক্ষেত্রে)' : 'Passport-size photograph (where applicable)'}</li></ol>`
    : '';
  const body = `<div class="tpl tpl-${styleKey}">
<p>${t.date}: ${ph('date')}</p>
<p>${t.to}<br/><strong>${ph('recipient_name')}</strong><br/>${ph('organization')}<br/>${ph('organization_address')}</p>
<p class="subject">${t.subject}: ${lang === 'bn' ? `${title} প্রসঙ্গে` : `Application for ${titleEn.replace(/ Application$/, '').toLowerCase()}`}।</p>
<p>${t.sir}</p>
<p>${esc(lang === 'bn' ? sentBn : sentEn)}</p>
<p>${nl2br('reason')}</p>
${particularsTable(lang, extra)}
<p>${variant === 'detailed' ? t.detailedNote : t.standardNote}</p>
${enclosures}
<p class="sign">${t.faithfully}<br/><br/>______________________<br/>${ph('full_name')}<br/>${ph('present_address')}<br/>${t.mobile}: ${ph('phone')}</p>
</div>`;
  const keys = ['date', 'recipient_name', 'organization', 'organization_address', 'reason', ...extra, 'full_name', 'present_address', 'phone'];
  return { body, keys };
}

// =================================================================== LETTER
F.recipient_address = ['Recipient address', 'প্রাপকের ঠিকানা', 'textarea', false, 'House, Road, Area, District', 'বাসা, রোড, এলাকা, জেলা'];
// [slug, titleEn, titleBn, bodySentenceEn, bodySentenceBn, extraFieldKeys]
const LETTERS = [
  ['offer', 'Job Offer Letter', 'চাকরির অফার লেটার', 'We are pleased to offer you the position mentioned below on the terms stated. Please confirm your acceptance by signing and returning a copy of this letter.', 'নিম্নে উল্লিখিত শর্তে আপনাকে উল্লিখিত পদে নিয়োগের প্রস্তাব দিতে পেরে আমরা আনন্দিত। এই চিঠির একটি কপিতে স্বাক্ষর করে সম্মতি জানানোর অনুরোধ করা হলো।', ['position', 'department', 'salary', 'joining_date']],
  ['appointment', 'Appointment Letter', 'নিয়োগপত্র', 'With reference to your application and interview, you are hereby appointed to the post mentioned below under the terms and conditions of the organisation.', 'আপনার আবেদন ও সাক্ষাৎকারের প্রেক্ষিতে প্রতিষ্ঠানের শর্তাবলি অনুযায়ী নিম্নে উল্লিখিত পদে আপনাকে নিয়োগ দেওয়া হলো।', ['position', 'department', 'salary', 'joining_date', 'employee_id']],
  ['joining', 'Joining Letter', 'যোগদানপত্র', 'With reference to my appointment letter, I hereby join my duty in the post mentioned below from today and undertake to abide by all rules of the organisation.', 'আমার নিয়োগপত্রের প্রেক্ষিতে আজ থেকে নিম্নে উল্লিখিত পদে দায়িত্বে যোগদান করছি এবং প্রতিষ্ঠানের সকল বিধি মেনে চলার অঙ্গীকার করছি।', ['position', 'department', 'joining_date', 'employee_id']],
  ['confirmation', 'Job Confirmation Letter', 'চাকরি স্থায়ীকরণের চিঠি', 'We are pleased to confirm your service in the post mentioned below with effect from the date stated, on successful completion of your probation period.', 'প্রবেশনকাল সফলভাবে সম্পন্ন করায় উল্লিখিত তারিখ থেকে নিম্নের পদে আপনার চাকরি স্থায়ী করা হলো।', ['position', 'department', 'employee_id', 'salary']],
  ['warning', 'Warning Letter', 'সতর্কীকরণ পত্র', 'It has been observed that your conduct/performance described below is not acceptable. You are hereby warned to rectify yourself immediately, failing which disciplinary action will be taken.', 'লক্ষ্য করা গেছে যে, নিম্নে বর্ণিত আপনার আচরণ/কর্মদক্ষতা গ্রহণযোগ্য নয়। অবিলম্বে নিজেকে সংশোধনের জন্য সতর্ক করা হলো, অন্যথায় শাস্তিমূলক ব্যবস্থা নেওয়া হবে।', ['position', 'department', 'employee_id']],
  ['show-cause', 'Show Cause Notice', 'কারণ দর্শানোর নোটিশ', 'You are hereby asked to show cause in writing within the time mentioned below why disciplinary action shall not be taken against you for the allegation stated.', 'নিম্নে উল্লিখিত অভিযোগের জন্য কেন আপনার বিরুদ্ধে শাস্তিমূলক ব্যবস্থা নেওয়া হবে না, তা নির্ধারিত সময়ের মধ্যে লিখিতভাবে জানানোর জন্য বলা হলো।', ['position', 'department', 'employee_id', 'to_date']],
  ['termination', 'Termination Letter', 'চাকরিচ্যুতির চিঠি', 'This is to inform you that your service is terminated with effect from the date mentioned below as per the terms of your appointment and applicable law.', 'এতদ্বারা জানানো যাচ্ছে যে, নিয়োগের শর্ত ও প্রযোজ্য আইন অনুযায়ী নিম্নে উল্লিখিত তারিখ থেকে আপনার চাকরির অবসান ঘটানো হলো।', ['position', 'department', 'employee_id', 'to_date']],
  ['relieving', 'Relieving Letter', 'অব্যাহতিপত্র', 'This is to certify that the person mentioned below has been relieved from duties of this organisation with effect from the date stated, after proper handover.', 'প্রত্যয়ন করা যাচ্ছে যে, যথাযথ হস্তান্তরের পর নিম্নে উল্লিখিত ব্যক্তিকে উল্লিখিত তারিখ থেকে এ প্রতিষ্ঠানের দায়িত্ব থেকে অব্যাহতি দেওয়া হলো।', ['position', 'department', 'employee_id', 'joining_date', 'to_date']],
  ['noc', 'No Objection Certificate (NOC)', 'অনাপত্তি সনদ (এনওসি)', 'This is to certify that we have no objection to the person mentioned below for the purpose stated, as long as it does not hamper official duties.', 'প্রত্যয়ন করা যাচ্ছে যে, দাপ্তরিক দায়িত্বে ব্যাঘাত না ঘটলে নিম্নে উল্লিখিত ব্যক্তির উল্লিখিত উদ্দেশ্যে আমাদের কোনো আপত্তি নেই।', ['position', 'department', 'nid_number', 'passport_no']],
  ['authorization', 'Authorization Letter', 'ক্ষমতাপত্র / অথরাইজেশন লেটার', 'I hereby authorize the person mentioned below to act on my behalf for the purpose stated and request all concerned to cooperate with him/her.', 'এতদ্বারা নিম্নে উল্লিখিত ব্যক্তিকে উল্লিখিত উদ্দেশ্যে আমার পক্ষে কাজ করার ক্ষমতা প্রদান করছি এবং সংশ্লিষ্ট সকলকে সহযোগিতার অনুরোধ জানাচ্ছি।', ['nid_number', 'duration']],
  ['invitation', 'Invitation Letter', 'আমন্ত্রণপত্র', 'We cordially invite you to attend the programme mentioned below. Your presence will make the occasion meaningful and encouraging for us.', 'নিম্নে উল্লিখিত অনুষ্ঠানে উপস্থিত থাকার জন্য আপনাকে সাদর আমন্ত্রণ জানাচ্ছি। আপনার উপস্থিতি অনুষ্ঠানটিকে অর্থবহ ও উৎসাহব্যঞ্জক করবে।', ['event_date', 'venue']],
  ['quotation', 'Quotation Letter', 'কোটেশন পত্র', 'With reference to your enquiry, we are pleased to submit our quotation for the items/services mentioned below at the most competitive rates.', 'আপনার অনুসন্ধানের প্রেক্ষিতে নিম্নে উল্লিখিত পণ্য/সেবার জন্য সবচেয়ে প্রতিযোগিতামূলক দরে আমাদের কোটেশন পেশ করছি।', ['items_table', 'total_amount', 'validity']],
  ['work-order', 'Work Order', 'কার্যাদেশ', 'You are hereby awarded the work/supply mentioned below as per your quotation and agreed terms. Please complete the work within the stipulated time maintaining quality.', 'আপনার কোটেশন ও সম্মত শর্ত অনুযায়ী নিম্নে উল্লিখিত কাজ/সরবরাহের কার্যাদেশ দেওয়া হলো। মান বজায় রেখে নির্ধারিত সময়ে কাজ সম্পন্ন করার অনুরোধ করা হলো।', ['items_table', 'total_amount', 'to_date']],
  ['experience-certificate', 'Experience Certificate', 'অভিজ্ঞতা সনদ', 'This is to certify that the person mentioned below worked in this organisation in the post and period stated, and his/her performance and conduct were satisfactory.', 'প্রত্যয়ন করা যাচ্ছে যে, নিম্নে উল্লিখিত ব্যক্তি উল্লিখিত পদে ও সময়ে এ প্রতিষ্ঠানে কর্মরত ছিলেন এবং তাঁর কর্মদক্ষতা ও আচরণ সন্তোষজনক ছিল।', ['position', 'department', 'joining_date', 'to_date']],
  ['salary-certificate', 'Salary Certificate', 'বেতন সনদ', 'This is to certify that the person mentioned below is an employee of this organisation and draws the monthly salary stated below.', 'প্রত্যয়ন করা যাচ্ছে যে, নিম্নে উল্লিখিত ব্যক্তি এ প্রতিষ্ঠানের কর্মচারী এবং নিম্নে উল্লিখিত মাসিক বেতন গ্রহণ করেন।', ['position', 'department', 'employee_id', 'salary']],
  ['reference', 'Reference Letter', 'রেফারেন্স লেটার', 'I know the person mentioned below personally/professionally and recommend him/her as sincere, responsible and capable of the responsibility stated.', 'নিম্নে উল্লিখিত ব্যক্তিকে আমি ব্যক্তিগত/পেশাগতভাবে চিনি এবং তাঁকে আন্তরিক, দায়িত্বশীল ও উল্লিখিত দায়িত্বের যোগ্য হিসেবে সুপারিশ করছি।', ['position', 'duration']],
  ['appreciation', 'Appreciation Letter', 'প্রশংসাপত্র', 'We sincerely appreciate your outstanding contribution described below. Your dedication has set an example for the whole team.', 'নিম্নে বর্ণিত আপনার অসাধারণ অবদানের জন্য আন্তরিক প্রশংসা করছি। আপনার নিষ্ঠা পুরো দলের জন্য উদাহরণ হয়ে থাকবে।', ['position', 'department']],
  ['meeting-notice', 'Meeting Notice Letter', 'সভার নোটিশ', 'A meeting will be held as per the schedule below. All concerned are requested to attend in time with necessary documents.', 'নিম্নের সময়সূচি অনুযায়ী একটি সভা অনুষ্ঠিত হবে। সংশ্লিষ্ট সকলকে প্রয়োজনীয় কাগজপত্রসহ যথাসময়ে উপস্থিত থাকার অনুরোধ করা হলো।', ['event_date', 'venue', 'meeting_agenda']],
  ['tender-notice', 'Tender Notice', 'দরপত্র বিজ্ঞপ্তি', 'Sealed tenders are invited from eligible contractors/suppliers for the work mentioned below. Tender documents may be collected from the office during working hours.', 'নিম্নে উল্লিখিত কাজের জন্য যোগ্য ঠিকাদার/সরবরাহকারীদের কাছ থেকে সিলমোহরকৃত দরপত্র আহ্বান করা যাচ্ছে। অফিস চলাকালীন দরপত্রের কাগজপত্র সংগ্রহ করা যাবে।', ['total_amount', 'to_date', 'venue']],
  ['payment-reminder', 'Payment Reminder Letter', 'বকেয়া পরিশোধের তাগাদাপত্র', 'This is a gentle reminder that the amount mentioned below remains unpaid against our bill. Please arrange payment at the earliest to continue smooth business relations.', 'স্মরণ করিয়ে দেওয়া যাচ্ছে যে, আমাদের বিলের বিপরীতে নিম্নের টাকা এখনো অপরিশোধিত রয়েছে। সুষ্ঠু ব্যবসায়িক সম্পর্কের স্বার্থে দ্রুত পরিশোধের অনুরোধ করা হলো।', ['invoice_no', 'total_amount', 'to_date']],
  ['forwarding', 'Forwarding Letter', 'অগ্রায়ণপত্র', 'The documents mentioned below are forwarded herewith for your kind information and necessary action.', 'আপনার সদয় অবগতি ও প্রয়োজনীয় ব্যবস্থা গ্রহণের জন্য নিম্নে উল্লিখিত কাগজপত্র এতৎসঙ্গে অগ্রায়ণ করা হলো।', ['reference_no', 'items_table']],
  ['recommendation', 'Recommendation Letter', 'সুপারিশপত্র', 'I strongly recommend the person mentioned below for the purpose stated, considering his/her merit, character and past performance.', 'মেধা, চরিত্র ও অতীত কর্মদক্ষতা বিবেচনায় নিম্নে উল্লিখিত ব্যক্তিকে উল্লিখিত উদ্দেশ্যে জোরালোভাবে সুপারিশ করছি।', ['position', 'education']],
  ['acceptance', 'Acceptance Letter', 'গ্রহণপত্র / সম্মতিপত্র', 'I hereby accept the offer/terms mentioned below and agree to abide by all conditions stated therein.', 'এতদ্বারা নিম্নে উল্লিখিত প্রস্তাব/শর্ত গ্রহণ করছি এবং তাতে উল্লিখিত সকল শর্ত মেনে চলতে সম্মত আছি।', ['position', 'salary', 'joining_date']],
  ['salary-increase', 'Salary Increase Letter', 'বেতন বৃদ্ধির চিঠি', 'We are pleased to inform you that your salary has been increased as mentioned below in recognition of your performance, effective from the stated date.', 'আপনার কর্মদক্ষতার স্বীকৃতিস্বরূপ উল্লিখিত তারিখ থেকে নিম্নে বর্ণিত হারে বেতন বৃদ্ধি করা হয়েছে বলে জানাতে পেরে আনন্দিত।', ['position', 'department', 'salary']],
  ['transfer-order', 'Transfer Order Letter', 'বদলির আদেশপত্র', 'You are hereby transferred to the place/post mentioned below with immediate effect. Please hand over your charge properly and join the new place in time.', 'এতদ্বারা আপনাকে অবিলম্বে কার্যকরভাবে নিম্নে উল্লিখিত স্থান/পদে বদলি করা হলো। যথাযথভাবে দায়িত্ব হস্তান্তর করে যথাসময়ে নতুন কর্মস্থলে যোগদান করুন।', ['position', 'department', 'employee_id', 'to_date']],
  ['internship', 'Internship Offer Letter', 'ইন্টার্নশিপ অফার লেটার', 'We are pleased to offer you an internship in the department mentioned below for the stated period, under the supervision of our team.', 'আমাদের দলের তত্ত্বাবধানে উল্লিখিত সময়ের জন্য নিম্নের বিভাগে আপনাকে ইন্টার্নশিপের প্রস্তাব দিতে পেরে আনন্দিত।', ['department', 'from_date', 'to_date', 'salary']],
  ['sponsorship', 'Sponsorship Letter', 'স্পন্সরশিপ পত্র', 'We are pleased to sponsor the programme/person mentioned below as part of our social responsibility and brand promotion activities.', 'সামাজিক দায়বদ্ধতা ও ব্র্যান্ড প্রচারের অংশ হিসেবে নিম্নে উল্লিখিত অনুষ্ঠান/ব্যক্তিকে স্পন্সর করতে পেরে আনন্দিত।', ['event_date', 'venue', 'total_amount']],
  ['bank-introduction', 'Bank Introduction Letter', 'ব্যাংক পরিচিতিপত্র', 'This is to introduce the person mentioned below, who is known to us and maintains a satisfactory account/relation with this organisation.', 'নিম্নে উল্লিখিত ব্যক্তিকে পরিচয় করিয়ে দেওয়া যাচ্ছে, যিনি আমাদের পরিচিত এবং এ প্রতিষ্ঠানের সঙ্গে সন্তোষজনক হিসাব/সম্পর্ক বজায় রাখেন।', ['account_no', 'nid_number']],
  ['leave-approval', 'Leave Approval Letter', 'ছুটি মঞ্জুরের চিঠি', 'Your leave application has been approved for the period mentioned below. Please hand over your duties before proceeding on leave.', 'নিম্নে উল্লিখিত সময়ের জন্য আপনার ছুটির আবেদন মঞ্জুর করা হলো। ছুটিতে যাওয়ার আগে দায়িত্ব হস্তান্তর করার অনুরোধ করা হলো।', ['position', 'department', 'from_date', 'to_date']],
  ['price-increase-notice', 'Price Revision Notice Letter', 'মূল্য সংশোধনের বিজ্ঞপ্তি', 'Due to increase in raw material and transport costs, our prices will be revised as mentioned below with effect from the stated date. We appreciate your continued support.', 'কাঁচামাল ও পরিবহন ব্যয় বৃদ্ধির কারণে উল্লিখিত তারিখ থেকে নিম্নে বর্ণিত হারে আমাদের মূল্য সংশোধন করা হবে। আপনাদের অব্যাহত সহযোগিতার জন্য কৃতজ্ঞ।', ['items_table', 'from_date']],
];
F.passport_no = ['Passport no.', 'পাসপোর্ট নং', 'text', false, 'A0xxxxxxx', 'A0xxxxxxx'];

function buildLetter(spec, lang, styleKey, variant) {
  const [slug, titleEn, titleBn, sentEn, sentBn, extra] = spec;
  const t = L[lang];
  const title = lang === 'bn' ? titleBn : titleEn;
  const terms = variant === 'detailed'
    ? `<h2>${t.terms}</h2><ol><li>${lang === 'bn' ? 'এই চিঠির শর্তাবলি উভয় পক্ষের জন্য বাধ্যতামূলক।' : 'The terms of this letter are binding on both parties.'}</li><li>${lang === 'bn' ? 'কোনো পরিবর্তন লিখিতভাবে জানানো হবে।' : 'Any change will be communicated in writing.'}</li><li>${lang === 'bn' ? 'বিরোধ দেখা দিলে আলোচনার মাধ্যমে নিষ্পত্তি করা হবে।' : 'Any dispute will be settled through discussion first.'}</li></ol>`
    : '';
  const body = `<div class="tpl tpl-${styleKey}">
<h1>${ph('organization')}</h1>
<p style="text-align:center" class="muted">${ph('organization_address')} | ${t.mobile}: ${ph('phone')}</p>
<p>${t.ref}: ${ph('reference_no')}<span style="float:right">${t.date}: ${ph('date')}</span></p>
<p>${t.to}<br/><strong>${ph('recipient_name')}</strong><br/>${ph('recipient_address')}</p>
<p class="subject">${t.subject}: ${title}</p>
<p>${t.sir}</p>
<p>${esc(lang === 'bn' ? sentBn : sentEn)}</p>
<p>${nl2br('reason')}</p>
${particularsTable(lang, extra)}
<p>${variant === 'detailed' ? t.detailedNote : t.standardNote}</p>
${terms}
<p class="sign">${t.sincerely}<br/><br/>______________________<br/>${ph('signatory_name')}<br/>${ph('signatory_title')}<br/>${ph('organization')}</p>
</div>`;
  const keys = ['organization', 'organization_address', 'phone', 'reference_no', 'date', 'recipient_name', 'recipient_address', 'reason', ...extra, 'signatory_name', 'signatory_title'];
  return { body, keys };
}

// ==================================================================== LEGAL
const LEGAL = [
  ['rent-residential', 'Residential House Rent Agreement', 'বাসা ভাড়ার চুক্তিপত্র', 'The first party lets out and the second party takes on rent the flat/house described below for residential purpose only, on the terms stated herein.', 'প্রথম পক্ষ নিম্নে বর্ণিত ফ্ল্যাট/বাসা শুধুমাত্র আবাসিক উদ্দেশ্যে ভাড়া দিলেন এবং দ্বিতীয় পক্ষ এখানে উল্লিখিত শর্তে ভাড়া নিলেন।', ['property_address', 'monthly_rent', 'advance_amount', 'duration']],
  ['rent-commercial', 'Commercial Shop Rent Agreement', 'দোকান ভাড়ার চুক্তিপত্র', 'The first party lets out the shop/space described below for commercial use and the second party agrees to pay rent and maintain the premises properly.', 'প্রথম পক্ষ নিম্নে বর্ণিত দোকান/জায়গা বাণিজ্যিক ব্যবহারের জন্য ভাড়া দিলেন এবং দ্বিতীয় পক্ষ ভাড়া পরিশোধ ও জায়গাটি যথাযথভাবে রক্ষণাবেক্ষণে সম্মত হলেন।', ['property_address', 'monthly_rent', 'advance_amount', 'duration', 'trade_name']],
  ['loan-agreement', 'Loan Agreement', 'ঋণ চুক্তিপত্র', 'The first party lends and the second party borrows the amount stated below, which shall be repaid in instalments within the agreed period.', 'প্রথম পক্ষ নিম্নে উল্লিখিত টাকা ঋণ দিলেন এবং দ্বিতীয় পক্ষ তা গ্রহণ করে সম্মত মেয়াদের মধ্যে কিস্তিতে পরিশোধ করবেন।', ['salary', 'amount_words', 'instalment', 'duration', 'loan_purpose']],
  ['partnership', 'Partnership Deed', 'অংশীদারি চুক্তিপত্র', 'The parties hereby agree to run the business mentioned below in partnership, sharing capital, profit and loss in the ratio agreed between them.', 'পক্ষগণ এতদ্বারা নিম্নে উল্লিখিত ব্যবসা অংশীদারিত্বে পরিচালনায় সম্মত হলেন এবং মূলধন, লাভ ও ক্ষতি নিজেদের সম্মত অনুপাতে ভাগ করবেন।', ['trade_name', 'salary', 'duration']],
  ['affidavit-age', 'Affidavit for Age Correction', 'বয়স সংশোধনের হলফনামা', 'I solemnly affirm that my correct date of birth is as stated below and the different date appearing in my document is a clerical mistake.', 'আমি শপথপূর্বক ঘোষণা করছি যে, আমার সঠিক জন্ম তারিখ নিম্নে উল্লিখিত এবং নথিতে ভিন্ন তারিখটি করণিক ভুল।', ['date_of_birth', 'nid_number', 'father_name']],
  ['affidavit-name', 'Affidavit for Name Correction', 'নাম সংশোধনের হলফনামা', 'I solemnly affirm that the names mentioned below belong to one and the same person, that is myself, and the variation occurred due to spelling mistake.', 'আমি শপথপূর্বক ঘোষণা করছি যে, নিম্নে উল্লিখিত নামগুলো একই ব্যক্তির, অর্থাৎ আমার নিজের, এবং বানান ভুলের কারণে পার্থক্য ঘটেছে।', ['nid_number', 'father_name', 'certificate_no']],
  ['affidavit-income', 'Income Affidavit / Declaration', 'আয়ের হলফনামা / ঘোষণাপত্র', 'I solemnly declare that my monthly/annual income from the sources stated below is true and I make this declaration for official purposes.', 'আমি শপথপূর্বক ঘোষণা করছি যে, নিম্নে উল্লিখিত উৎস থেকে আমার মাসিক/বার্ষিক আয় সত্য এবং দাপ্তরিক প্রয়োজনে এই ঘোষণা দিচ্ছি।', ['occupation', 'salary', 'nid_number']],
  ['agreement-sale', 'Agreement for Sale (Baina)', 'বায়না চুক্তিপত্র', 'The first party agrees to sell and the second party agrees to purchase the property described below at the price stated, against earnest money received.', 'প্রথম পক্ষ নিম্নে বর্ণিত সম্পত্তি উল্লিখিত মূল্যে বিক্রয়ে এবং দ্বিতীয় পক্ষ বায়নার টাকা দিয়ে ক্রয়ে সম্মত হলেন।', ['property_address', 'salary', 'advance_amount', 'duration']],
  ['agreement-service', 'Service Agreement', 'সেবা চুক্তিপত্র', 'The first party engages the second party to provide the services described below in exchange of the agreed remuneration and timeline.', 'সম্মত পারিশ্রমিক ও সময়সীমার বিনিময়ে নিম্নে বর্ণিত সেবা প্রদানের জন্য প্রথম পক্ষ দ্বিতীয় পক্ষকে নিয়োজিত করলেন।', ['salary', 'duration', 'from_date', 'to_date']],
  ['agreement-employment', 'Employment Contract', 'চাকরির চুক্তিপত্র', 'The employer appoints and the employee accepts the post mentioned below on the salary, duties and conditions stated in this contract.', 'এই চুক্তিতে উল্লিখিত বেতন, দায়িত্ব ও শর্তে নিয়োগকর্তা নিম্নের পদে নিয়োগ দিলেন এবং কর্মচারী তা গ্রহণ করলেন।', ['position', 'department', 'salary', 'joining_date']],
  ['mou', 'Memorandum of Understanding (MoU)', 'সমঝোতা স্মারক (MoU)', 'Both parties record their mutual understanding to cooperate in the field mentioned below on the basis of goodwill and the points stated herein.', 'উভয় পক্ষ সদিচ্ছা ও এখানে উল্লিখিত বিষয়গুলোর ভিত্তিতে নিম্নের ক্ষেত্রে সহযোগিতার পারস্পরিক সমঝোতা লিপিবদ্ধ করলেন।', ['duration', 'from_date', 'to_date']],
  ['undertaking', 'Undertaking / Bond', 'অঙ্গীকারনামা', 'I hereby undertake to abide by the conditions stated below and understand that violation may result in cancellation and legal action.', 'এতদ্বারা নিম্নে উল্লিখিত শর্ত মেনে চলার অঙ্গীকার করছি এবং বুঝতে পারছি যে লঙ্ঘন করলে বাতিল ও আইনি ব্যবস্থা হতে পারে।', ['nid_number', 'duration']],
  ['power-of-attorney', 'Power of Attorney (Draft)', 'পাওয়ার অব অ্যাটর্নি (খসড়া)', 'I hereby appoint the person mentioned below as my lawful attorney to act on my behalf for the purposes stated in this deed.', 'এতদ্বারা নিম্নে উল্লিখিত ব্যক্তিকে এই দলিলে উল্লিখিত উদ্দেশ্যে আমার পক্ষে কাজ করার জন্য আইনসম্মত অ্যাটর্নি নিয়োগ করলাম।', ['property_address', 'duration', 'nid_number']],
  ['deed-gift', 'Gift Deed (Draft)', 'দানপত্র দলিল (খসড়া)', 'Out of love and affection, the donor hereby gifts the property described below to the donee, who accepts the gift with gratitude.', 'ভালোবাসা ও স্নেহবশত দাতা নিম্নে বর্ণিত সম্পত্তি গ্রহীতাকে দান করলেন এবং গ্রহীতা কৃতজ্ঞতার সঙ্গে তা গ্রহণ করলেন।', ['property_address', 'father_name']],
  ['hire-purchase', 'Hire Purchase Agreement', 'কিস্তিতে ক্রয় চুক্তিপত্র', 'The hirer takes the goods/vehicle described below on hire purchase and shall pay the price in monthly instalments until full payment.', 'ভাড়াটিয়া-ক্রেতা নিম্নে বর্ণিত পণ্য/যানবাহন কিস্তিতে ক্রয়ের শর্তে গ্রহণ করলেন এবং সম্পূর্ণ পরিশোধ না হওয়া পর্যন্ত মাসিক কিস্তি দেবেন।', ['product_name', 'price', 'advance_amount', 'instalment', 'duration']],
  ['sublet', 'Sublet Agreement', 'সাবলেট চুক্তিপত্র', 'With the consent of the owner, the first party sublets a room/portion described below to the second party for residential purpose.', 'মালিকের সম্মতিক্রমে প্রথম পক্ষ নিম্নে বর্ণিত কক্ষ/অংশ আবাসিক উদ্দেশ্যে দ্বিতীয় পক্ষকে সাবলেট দিলেন।', ['property_address', 'monthly_rent', 'advance_amount', 'duration']],
  ['affidavit-unmarried', 'Affidavit of Unmarried Status', 'অবিবাহিত মর্মে হলফনামা', 'I solemnly affirm that I am unmarried and have never been married before, and I make this affidavit for the purpose stated below.', 'আমি শপথপূর্বক ঘোষণা করছি যে, আমি অবিবাহিত এবং পূর্বে কখনো বিবাহিত ছিলাম না; নিম্নে উল্লিখিত উদ্দেশ্যে এই হলফনামা দিচ্ছি।', ['date_of_birth', 'nid_number', 'father_name']],
  ['agreement-construction', 'Building Construction Agreement', 'ভবন নির্মাণ চুক্তিপত্র', 'The owner engages the contractor to construct the building described below as per approved drawing, specification and agreed rate.', 'অনুমোদিত নকশা, স্পেসিফিকেশন ও সম্মত দর অনুযায়ী নিম্নে বর্ণিত ভবন নির্মাণের জন্য মালিক ঠিকাদারকে নিয়োজিত করলেন।', ['property_address', 'salary', 'duration', 'from_date']],
  ['agreement-vehicle-rent', 'Vehicle Rent Agreement', 'গাড়ি ভাড়ার চুক্তিপত্র', 'The owner lets out the vehicle described below on monthly rent and the hirer shall maintain it and bear fuel and routine costs.', 'মালিক নিম্নে বর্ণিত যানবাহন মাসিক ভাড়ায় দিলেন এবং ভাড়াটিয়া তা রক্ষণাবেক্ষণ করে জ্বালানি ও নিয়মিত খরচ বহন করবেন।', ['vehicle_type', 'monthly_rent', 'advance_amount', 'duration']],
  ['affidavit-address', 'Address Proof Affidavit', 'ঠিকানার প্রমাণ হলফনামা', 'I solemnly affirm that I have been residing at the address stated below for the period mentioned and this may be used as address proof.', 'আমি শপথপূর্বক ঘোষণা করছি যে, উল্লিখিত সময় ধরে নিম্নের ঠিকানায় বসবাস করছি এবং এটি ঠিকানার প্রমাণ হিসেবে ব্যবহার করা যাবে।', ['nid_number', 'duration', 'father_name']],
];

function buildLegal(spec, lang, styleKey, variant) {
  const [slug, titleEn, titleBn, sentEn, sentBn, extra] = spec;
  const t = L[lang];
  const title = lang === 'bn' ? titleBn : titleEn;
  const baseClauses = lang === 'bn'
    ? ['উভয় পক্ষ সুস্থ মস্তিষ্কে ও স্বেচ্ছায় এই চুক্তিতে স্বাক্ষর করলেন।', 'কোনো পক্ষ শর্ত ভঙ্গ করলে অপর পক্ষ আইন অনুযায়ী ব্যবস্থা নিতে পারবেন।', 'এই চুক্তির মেয়াদ ও শর্ত পরিবর্তন লিখিত সম্মতিতে হবে।']
    : ['Both parties sign this agreement in sound mind and of their own free will.', 'If any party violates the terms, the other party may take legal action.', 'Any change to the period or terms shall be made by written consent.'];
  const extraClauses = lang === 'bn'
    ? ['বিরোধ দেখা দিলে প্রথমে আলোচনা ও মধ্যস্থতায় নিষ্পত্তির চেষ্টা করা হবে।', 'এই দলিলের একটি করে অনুলিপি উভয় পক্ষের কাছে থাকবে।', 'প্রযোজ্য ক্ষেত্রে সরকারি ফি ও কর বিধি অনুযায়ী পরিশোধ করা হবে।']
    : ['In case of dispute, settlement shall first be attempted through discussion and mediation.', 'Each party shall retain one copy of this deed.', 'Government fees and taxes, where applicable, shall be paid as per rules.'];
  const clauses = variant === 'detailed' ? [...baseClauses, ...extraClauses] : baseClauses;
  const body = `<div class="tpl tpl-${styleKey}">
<h1>${title}</h1>
<p>${t.date}: ${ph('date')}</p>
<p><strong>${t.party1}:</strong> ${ph('full_name')}, ${ph('present_address')}, ${t.mobile}: ${ph('phone')}</p>
<p><strong>${t.party2}:</strong> ${ph('second_party')}, ${ph('second_party_address')}</p>
<p>${esc(lang === 'bn' ? sentBn : sentEn)}</p>
<p>${nl2br('reason')}</p>
${particularsTable(lang, extra)}
<h2>${t.terms}</h2><ol>${clauses.map((c) => `<li>${c}</li>`).join('')}</ol>
<p class="muted">${t.legalDraft}</p>
<table><tr><td>${t.party1}<br/><br/>______________________<br/>${ph('full_name')}</td><td>${t.party2}<br/><br/>______________________<br/>${ph('second_party')}</td></tr></table>
<h2>${t.witness}</h2><p>1. ${ph('witness_1')}<br/>2. ${ph('witness_2')}</p>
</div>`;
  const keys = ['date', 'full_name', 'present_address', 'phone', 'second_party', 'second_party_address', 'reason', ...extra, 'witness_1', 'witness_2'];
  return { body, keys };
}

// ================================================================ OFFICIAL
const OFFICIAL = [
  ['office-order', 'Office Order', 'অফিস আদেশ', 'In the interest of official work, the following order is issued with immediate effect for compliance by all concerned.', 'দাপ্তরিক কাজের স্বার্থে সংশ্লিষ্ট সকলের প্রতিপালনের জন্য অবিলম্বে কার্যকরভাবে নিম্নের আদেশ জারি করা হলো।', ['employee_id', 'department']],
  ['office-memo', 'Office Memorandum', 'অফিস স্মারক', 'The undersigned is directed to convey the decision/instruction mentioned below for information and necessary action.', 'নিম্নস্বাক্ষরকারী অবগতি ও প্রয়োজনীয় ব্যবস্থা গ্রহণের জন্য নিম্নে উল্লিখিত সিদ্ধান্ত/নির্দেশনা জানাতে নির্দেশিত হয়েছেন।', ['department', 'reference_no']],
  ['circular', 'Circular', 'পরিপত্র', 'All concerned are hereby informed of the instruction mentioned below, which shall be followed strictly from the date of issue.', 'সংশ্লিষ্ট সকলকে নিম্নে উল্লিখিত নির্দেশনা জানানো যাচ্ছে, যা জারির তারিখ থেকে কঠোরভাবে অনুসরণ করতে হবে।', ['department', 'from_date']],
  ['notice', 'Public Notice', 'গণবিজ্ঞপ্তি', 'Notice is hereby given to all concerned regarding the matter mentioned below. Interested persons are requested to contact the office in time.', 'নিম্নে উল্লিখিত বিষয়ে সংশ্লিষ্ট সকলকে এতদ্বারা বিজ্ঞপ্তি দেওয়া যাচ্ছে। আগ্রহীদের যথাসময়ে অফিসে যোগাযোগের অনুরোধ করা হলো।', ['venue', 'to_date']],
  ['meeting-minutes', 'Meeting Minutes', 'সভার কার্যবিবরণী', 'A meeting was held as scheduled below. After detailed discussion, the following decisions were taken unanimously.', 'নিম্নের সময়সূচি অনুযায়ী সভা অনুষ্ঠিত হয়। বিস্তারিত আলোচনার পর সর্বসম্মতিক্রমে নিম্নের সিদ্ধান্তসমূহ গৃহীত হয়।', ['event_date', 'venue', 'attendees', 'meeting_agenda']],
  ['attendance-sheet', 'Attendance Sheet', 'হাজিরা শিট', 'Attendance of officers/employees/students for the programme mentioned below is recorded in the sheet attached.', 'নিম্নে উল্লিখিত কর্মসূচিতে কর্মকর্তা/কর্মচারী/শিক্ষার্থীদের হাজিরা সংযুক্ত শিটে লিপিবদ্ধ করা হলো।', ['department', 'event_date', 'attendees']],
  ['duty-roster', 'Duty Roster', 'ডিউটি রোস্টার', 'The duty roster for the period mentioned below is hereby published. Everyone shall perform duty as per roster and report any problem to the authority.', 'নিম্নে উল্লিখিত সময়ের ডিউটি রোস্টার এতদ্বারা প্রকাশ করা হলো। সবাইকে রোস্টার অনুযায়ী দায়িত্ব পালন ও সমস্যা কর্তৃপক্ষকে জানাতে হবে।', ['department', 'from_date', 'to_date', 'attendees']],
  ['inventory-list', 'Inventory / Stock List', 'মজুদ তালিকা', 'The inventory of goods/equipment mentioned below was verified physically and found as recorded.', 'নিম্নে উল্লিখিত পণ্য/সরঞ্জামের মজুদ সরেজমিনে যাচাই করে রেকর্ড অনুযায়ী পাওয়া গেছে।', ['items_table', 'department']],
  ['handover', 'Charge Handover Certificate', 'দায়িত্ব হস্তান্তর সনদ', 'Charge of the post/section mentioned below has been handed over and taken over properly, including files, cash and equipment as per list.', 'তালিকা অনুযায়ী নথি, নগদ ও সরঞ্জামসহ নিম্নে উল্লিখিত পদ/শাখার দায়িত্ব যথাযথভাবে হস্তান্তর ও গ্রহণ করা হলো।', ['position', 'department', 'items_table']],
  ['tender-schedule', 'Tender Schedule', 'দরপত্রের সময়সূচি', 'The schedule for submission and opening of tenders for the work mentioned below is fixed as follows.', 'নিম্নে উল্লিখিত কাজের দরপত্র জমা ও খোলার সময়সূচি নিম্নরূপ নির্ধারণ করা হলো।', ['venue', 'to_date', 'total_amount']],
  ['quotation-comparison', 'Quotation Comparison Statement', 'কোটেশন তুলনামূলক বিবরণী', 'Quotations received for the items mentioned below were compared and the lowest responsive bidder is recommended for approval.', 'নিম্নে উল্লিখিত পণ্যের প্রাপ্ত কোটেশন তুলনা করে সর্বনিম্ন গ্রহণযোগ্য দরদাতাকে অনুমোদনের জন্য সুপারিশ করা হলো।', ['items_table', 'total_amount']],
  ['budget-statement', 'Budget Statement', 'বাজেট বিবরণী', 'The budget estimate for the financial year mentioned below is presented head-wise for approval of the authority.', 'কর্তৃপক্ষের অনুমোদনের জন্য নিম্নে উল্লিখিত অর্থবছরের বাজেট প্রাক্কলন খাতওয়ারি উপস্থাপন করা হলো।', ['year', 'items_table', 'total_amount']],
  ['audit-reply', 'Audit Objection Reply', 'অডিট আপত্তির জবাব', 'In reply to the audit objection mentioned below, the explanation and supporting documents are submitted for settlement of the objection.', 'নিম্নে উল্লিখিত অডিট আপত্তির জবাবে আপত্তি নিষ্পত্তির জন্য ব্যাখ্যা ও প্রমাণক কাগজপত্র দাখিল করা হলো।', ['reference_no', 'total_amount']],
  ['inspection-report', 'Inspection Report', 'পরিদর্শন প্রতিবেদন', 'An inspection was carried out as mentioned below. Findings, observations and recommendations are submitted herewith.', 'নিম্নে উল্লিখিতভাবে পরিদর্শন সম্পন্ন করা হয়। প্রাপ্ত তথ্য, পর্যবেক্ষণ ও সুপারিশ এতৎসঙ্গে দাখিল করা হলো।', ['venue', 'event_date', 'meeting_agenda']],
  ['training-nomination', 'Training Nomination Order', 'প্রশিক্ষণ মনোনয়ন আদেশ', 'The officers/employees mentioned below are nominated to attend the training programme stated, and shall report back after completion.', 'নিম্নে উল্লিখিত কর্মকর্তা/কর্মচারীদের উল্লিখিত প্রশিক্ষণে অংশগ্রহণের জন্য মনোনীত করা হলো এবং সমাপ্তির পর প্রতিবেদন দিতে হবে।', ['course_name', 'venue', 'from_date', 'to_date', 'attendees']],
  ['committee-formation', 'Committee Formation Order', 'কমিটি গঠনের আদেশ', 'A committee is hereby formed with the members mentioned below to perform the task stated and submit its report in time.', 'উল্লিখিত কাজ সম্পন্ন করে যথাসময়ে প্রতিবেদন দাখিলের জন্য নিম্নে উল্লিখিত সদস্যদের নিয়ে এতদ্বারা কমিটি গঠন করা হলো।', ['attendees', 'to_date']],
  ['delegation', 'Delegation of Authority', 'ক্ষমতা অর্পণ আদেশ', 'Authority mentioned below is hereby delegated to the officer stated, to be exercised in accordance with rules until further order.', 'পরবর্তী আদেশ না দেওয়া পর্যন্ত বিধি অনুযায়ী প্রয়োগের জন্য নিম্নে উল্লিখিত ক্ষমতা উল্লিখিত কর্মকর্তাকে অর্পণ করা হলো।', ['position', 'department', 'employee_id']],
  ['file-note', 'File Note / Note Sheet', 'নোটশিট', 'The matter mentioned below is placed for kind consideration and approval of the authority, with facts and rules stated.', 'তথ্য ও বিধি উল্লেখ করে নিম্নের বিষয়টি কর্তৃপক্ষের সদয় বিবেচনা ও অনুমোদনের জন্য উপস্থাপন করা হলো।', ['reference_no', 'total_amount']],
  ['press-release', 'Press Release', 'প্রেস বিজ্ঞপ্তি', 'The organisation informs the media and public about the matter mentioned below and requests wide publication.', 'নিম্নে উল্লিখিত বিষয়ে প্রতিষ্ঠানটি গণমাধ্যম ও জনসাধারণকে জানাচ্ছে এবং ব্যাপক প্রচারের অনুরোধ করছে।', ['event_date', 'venue']],
  ['holiday-notice', 'Holiday Notice', 'ছুটির বিজ্ঞপ্তি', 'The office/institution shall remain closed on the occasion mentioned below. Emergency services, if any, will continue as usual.', 'নিম্নে উল্লিখিত উপলক্ষে অফিস/প্রতিষ্ঠান বন্ধ থাকবে। জরুরি সেবা থাকলে যথারীতি চালু থাকবে।', ['from_date', 'to_date']],
  ['exam-routine', 'Examination Routine', 'পরীক্ষার রুটিন', 'The routine of the examination mentioned below is published for information of students, teachers and guardians.', 'শিক্ষার্থী, শিক্ষক ও অভিভাবকদের অবগতির জন্য নিম্নে উল্লিখিত পরীক্ষার রুটিন প্রকাশ করা হলো।', ['exam_name', 'class_name', 'items_table']],
  ['result-sheet', 'Result Sheet', 'ফলাফল শিট', 'The result of the examination mentioned below is published herewith. Students may collect mark sheets from the office.', 'নিম্নে উল্লিখিত পরীক্ষার ফলাফল এতৎসঙ্গে প্রকাশ করা হলো। শিক্ষার্থীরা অফিস থেকে মার্কশিট সংগ্রহ করতে পারবে।', ['exam_name', 'class_name', 'items_table']],
  ['leave-order', 'Leave Sanction Order', 'ছুটি মঞ্জুরের আদেশ', 'Leave of the officer/employee mentioned below is sanctioned for the period stated as per rules.', 'বিধি অনুযায়ী নিম্নে উল্লিখিত কর্মকর্তা/কর্মচারীর উল্লিখিত সময়ের ছুটি মঞ্জুর করা হলো।', ['position', 'department', 'from_date', 'to_date']],
  ['purchase-order', 'Purchase Order (Official)', 'ক্রয়াদেশ', 'Approval is hereby given to purchase the items mentioned below at the approved rate, following all financial rules.', 'সকল আর্থিক বিধি অনুসরণ করে অনুমোদিত দরে নিম্নে উল্লিখিত পণ্য ক্রয়ের অনুমোদন দেওয়া হলো।', ['items_table', 'total_amount', 'reference_no']],
];

function buildOfficial(spec, lang, styleKey, variant) {
  const [slug, titleEn, titleBn, sentEn, sentBn, extra] = spec;
  const t = L[lang];
  const title = lang === 'bn' ? titleBn : titleEn;
  const copyBlock = variant === 'detailed'
    ? `<p class="muted">${t.copyTo}<br/>1. ${lang === 'bn' ? 'সংশ্লিষ্ট শাখা/বিভাগ' : 'Concerned section/department'}<br/>2. ${lang === 'bn' ? 'নোটিশ বোর্ড' : 'Notice board'}<br/>3. ${lang === 'bn' ? 'অফিস কপি' : 'Office copy'}</p>`
    : '';
  const body = `<div class="tpl tpl-${styleKey}">
<h1>${ph('organization')}</h1>
<p style="text-align:center" class="muted">${ph('organization_address')}</p>
<p>${t.ref}: ${ph('reference_no')}<span style="float:right">${t.date}: ${ph('date')}</span></p>
<h1 style="font-size:14pt">${title}</h1>
<p>${esc(lang === 'bn' ? sentBn : sentEn)}</p>
<p>${nl2br('reason')}</p>
${particularsTable(lang, extra)}
<p>${variant === 'detailed' ? t.detailedNote : t.standardNote}</p>
<p class="sign">______________________<br/>${ph('signatory_name')}<br/>${ph('signatory_title')}<br/>${ph('organization')}<br/>${t.mobile}: ${ph('phone')}</p>
${copyBlock}
</div>`;
  const keys = ['organization', 'organization_address', 'reference_no', 'date', 'reason', ...extra, 'signatory_name', 'signatory_title', 'phone'];
  return { body, keys };
}

// =================================================================== DESIGN
// Real visual layouts: gradients, SVG shapes/patterns, typography and
// colour themes at exact print sizes (mm in @page + .design box).
const DESIGN_THEMES = {
  emerald: { en: 'Emerald Gold', bn: 'এমারল্ড গোল্ড', primary: '#065f46', secondary: '#10b981', accent: '#f59e0b', bg: '#ecfdf5', ink: '#064e3b', soft: '#d1fae5' },
  royal: { en: 'Royal Blue', bn: 'রয়্যাল ব্লু', primary: '#1e3a8a', secondary: '#2563eb', accent: '#f97316', bg: '#eff6ff', ink: '#172554', soft: '#dbeafe' },
  maroon: { en: 'Maroon Gold', bn: 'মেরুন গোল্ড', primary: '#7f1d1d', secondary: '#b91c1c', accent: '#d4af37', bg: '#fff7ed', ink: '#450a0a', soft: '#fee2e2' },
  teal: { en: 'Teal Sunset', bn: 'টিল সানসেট', primary: '#0f766e', secondary: '#06b6d4', accent: '#fb923c', bg: '#f0fdfa', ink: '#042f2e', soft: '#ccfbf1' },
};
const DESIGN_STYLES = {
  modern: { en: 'Modern', bn: 'আধুনিক' },
  classic: { en: 'Classic', bn: 'ক্লাসিক' },
  bold: { en: 'Bold', bn: 'বোল্ড' },
  minimal: { en: 'Minimal', bn: 'মিনিমাল' },
  islamic: { en: 'Islamic', bn: 'ইসলামিক' },
  festive: { en: 'Festive', bn: 'উৎসব' },
  corporate: { en: 'Corporate', bn: 'কর্পোরেট' },
};
// [slug, titleEn, titleBn, kind, paper, orientation, widthMm, heightMm, fieldKeys]
const DESIGN_TYPES = [
  ['visiting-card', 'Visiting Card', 'ভিজিটিং কার্ড', 'card', 'Card', 'landscape', 89, 54, ['business_name', 'owner_name', 'tagline', 'phone', 'email', 'business_address']],
  ['id-card-student', 'Student ID Card', 'শিক্ষার্থী আইডি কার্ড', 'id', 'Card', 'portrait', 54, 86, ['school_name', 'student_name', 'class_name', 'roll_no', 'guardian_name', 'phone']],
  ['id-card-office', 'Office ID Card', 'অফিস আইডি কার্ড', 'id', 'Card', 'portrait', 54, 86, ['business_name', 'full_name', 'position', 'department', 'employee_id', 'phone']],
  ['id-card-member', 'Member ID Card', 'সদস্য আইডি কার্ড', 'id', 'Card', 'portrait', 54, 86, ['business_name', 'full_name', 'member_no', 'phone', 'business_address']],
  ['banner-shop-opening', 'Shop Opening Banner', 'দোকান উদ্বোধনের ব্যানার', 'banner', 'Banner', 'landscape', 914, 610, ['headline', 'business_name', 'sub_headline', 'services_list', 'phone', 'business_address']],
  ['banner-eid', 'Eid Greeting Banner', 'ঈদ শুভেচ্ছা ব্যানার', 'banner', 'Banner', 'landscape', 914, 610, ['headline', 'business_name', 'sub_headline', 'owner_name', 'phone', 'business_address']],
  ['banner-admission', 'Admission Banner', 'ভর্তি ব্যানার', 'banner', 'Banner', 'landscape', 914, 610, ['headline', 'school_name', 'sub_headline', 'services_list', 'phone', 'business_address']],
  ['banner-waaz-mahfil', 'Waaz Mahfil Banner', 'ওয়াজ মাহফিলের ব্যানার', 'banner', 'Banner', 'landscape', 914, 610, ['headline', 'sub_headline', 'event_date', 'venue', 'host_name', 'phone']],
  ['poster-event', 'Event Poster', 'অনুষ্ঠানের পোস্টার', 'poster', 'Poster', 'portrait', 297, 420, ['headline', 'sub_headline', 'event_date', 'venue', 'business_name', 'phone']],
  ['poster-coaching', 'Coaching Admission Poster', 'কোচিং ভর্তির পোস্টার', 'poster', 'Poster', 'portrait', 297, 420, ['headline', 'business_name', 'sub_headline', 'services_list', 'phone', 'business_address']],
  ['leaflet-shop', 'Shop Leaflet', 'দোকানের লিফলেট', 'leaflet', 'A5', 'portrait', 148, 210, ['headline', 'business_name', 'sub_headline', 'services_list', 'discount', 'phone', 'business_address']],
  ['leaflet-coaching', 'Coaching Leaflet', 'কোচিং লিফলেট', 'leaflet', 'A5', 'portrait', 148, 210, ['headline', 'business_name', 'services_list', 'sub_headline', 'phone', 'business_address']],
  ['cash-memo', 'Cash Memo', 'ক্যাশ মেমো', 'table', 'A5', 'portrait', 148, 210, ['business_name', 'tagline', 'business_address', 'phone', 'invoice_no', 'date', 'customer_name', 'items_table', 'total_amount']],
  ['invoice', 'Invoice', 'ইনভয়েস', 'table', 'A4', 'portrait', 210, 297, ['business_name', 'business_address', 'phone', 'email', 'invoice_no', 'date', 'customer_name', 'items_table', 'total_amount', 'amount_words']],
  ['money-receipt', 'Money Receipt', 'মানি রিসিপ্ট', 'receipt', 'A5', 'landscape', 210, 148, ['business_name', 'business_address', 'invoice_no', 'date', 'customer_name', 'total_amount', 'amount_words', 'signatory_name']],
  ['letterhead', 'Letterhead Pad', 'লেটারহেড প্যাড', 'letterhead', 'A4', 'portrait', 210, 297, ['business_name', 'tagline', 'business_address', 'phone', 'email']],
  ['admission-form', 'Admission Form', 'ভর্তি ফরম', 'form', 'A4', 'portrait', 210, 297, ['school_name', 'business_address', 'student_name', 'father_name', 'mother_name', 'date_of_birth', 'class_name', 'guardian_name', 'phone', 'present_address']],
  ['price-list', 'Price List', 'মূল্য তালিকা', 'table', 'A4', 'portrait', 210, 297, ['business_name', 'headline', 'business_address', 'phone', 'services_list', 'validity']],
  ['menu-restaurant', 'Restaurant Menu', 'রেস্টুরেন্ট মেনু', 'menu', 'A4', 'portrait', 210, 297, ['business_name', 'tagline', 'services_list', 'phone', 'business_address']],
  ['certificate-achievement', 'Achievement Certificate', 'কৃতিত্বের সনদ', 'certificate', 'A4', 'landscape', 297, 210, ['business_name', 'full_name', 'course_name', 'date', 'certificate_no', 'signatory_name', 'signatory_title']],
  ['certificate-course', 'Course Completion Certificate', 'কোর্স সমাপনী সনদ', 'certificate', 'A4', 'landscape', 297, 210, ['business_name', 'full_name', 'course_name', 'duration', 'date', 'certificate_no', 'signatory_name']],
  ['invitation-wedding', 'Wedding Invitation Card', 'বিয়ের আমন্ত্রণ কার্ড', 'invitation', 'Card', 'portrait', 127, 178, ['bride_groom', 'host_name', 'event_date', 'venue', 'phone']],
  ['invitation-milad', 'Milad / Doa Mahfil Invitation', 'মিলাদ / দোয়া মাহফিলের আমন্ত্রণ', 'invitation', 'Card', 'portrait', 127, 178, ['headline', 'host_name', 'event_date', 'venue', 'phone']],
  ['shop-signboard', 'Shop Signboard', 'দোকানের সাইনবোর্ড', 'signboard', 'Banner', 'landscape', 1219, 305, ['business_name', 'tagline', 'services_list', 'phone', 'business_address']],
  ['discount-coupon', 'Discount Coupon', 'ডিসকাউন্ট কুপন', 'coupon', 'Card', 'landscape', 89, 54, ['business_name', 'discount', 'sub_headline', 'validity', 'phone']],
  ['product-label', 'Product Label', 'পণ্যের লেবেল', 'label', 'Card', 'landscape', 90, 50, ['product_name', 'business_name', 'price', 'phone']],
  ['wall-calendar', 'Wall Calendar', 'দেয়াল ক্যালেন্ডার', 'calendar', 'Poster', 'portrait', 297, 420, ['business_name', 'year', 'tagline', 'phone', 'business_address']],
];
F.member_no = ['Member no.', 'সদস্য নং', 'text', false, 'MEM-2026-001', 'MEM-২০২৬-০০১'];

function starPattern(color, opacity = 0.16) {
  // Eight-point star geometric band (Islamic ornament), pure SVG.
  const star = (cx) => `<polygon points="${cx},6 ${cx + 4},16 ${cx + 14},16 ${cx + 6},22 ${cx + 9},32 ${cx},26 ${cx - 9},32 ${cx - 6},22 ${cx - 14},16 ${cx - 4},16" fill="${color}" opacity="${opacity}"/>`;
  return `<svg width="100%" height="38" viewBox="0 0 640 38" preserveAspectRatio="none" aria-hidden="true">${[40, 120, 200, 280, 360, 440, 520, 600].map(star).join('')}</svg>`;
}
function bunting(theme) {
  const cols = [theme.accent, theme.secondary, '#ffffff', theme.primary];
  const flags = Array.from({ length: 12 }, (_, i) =>
    `<polygon points="${i * 54},0 ${i * 54 + 54},0 ${i * 54 + 27},44" fill="${cols[i % 4]}" opacity="0.92"/>`).join('');
  return `<svg width="100%" height="46" viewBox="0 0 648 46" preserveAspectRatio="none" aria-hidden="true"><path d="M0,2 Q324,34 648,2" stroke="rgba(255,255,255,.75)" fill="none" stroke-width="2"/>${flags}</svg>`;
}
function waveSvg(color, flip = false) {
  return `<svg width="100%" height="54" viewBox="0 0 640 54" preserveAspectRatio="none" aria-hidden="true" style="display:block;${flip ? 'transform:scaleY(-1);' : ''}"><path d="M0,34 C120,58 220,4 360,22 C480,37 560,50 640,26 L640,54 L0,54 Z" fill="${color}"/></svg>`;
}
function sealSvg(theme) {
  return `<svg width="86" height="86" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="${theme.accent}" stroke-width="3"/><circle cx="50" cy="50" r="34" fill="${theme.primary}"/><polygon points="50,28 56,44 73,44 59,54 64,71 50,61 36,71 41,54 27,44 44,44" fill="${theme.accent}"/></svg>`;
}
function logoMark(theme, dark = false) {
  return `<svg width="52" height="52" viewBox="0 0 64 64" aria-hidden="true"><rect x="4" y="4" width="56" height="56" rx="14" fill="${dark ? theme.primary : theme.accent}"/><path d="M18 44 L32 18 L46 44 L38 44 L32 31 L26 44 Z" fill="#fff"/></svg>`;
}

// Visual shell per style: background, ornament, text colours, heading font.
function designShell(styleKey, theme, lang) {
  const serif = lang === 'en' ? `'Playfair Display',Georgia,serif` : `'Hind Siliguri',sans-serif`;
  const sans = lang === 'en' ? `Montserrat,'Hind Siliguri',sans-serif` : `'Hind Siliguri',sans-serif`;
  switch (styleKey) {
    case 'modern': return { bg: `linear-gradient(135deg,${theme.primary} 0%,${theme.secondary} 62%,${theme.accent} 135%)`, fg: '#ffffff', sub: 'rgba(255,255,255,.88)', panel: 'rgba(255,255,255,.14)', headingFont: sans, ornament: waveSvg('rgba(255,255,255,.18)', true), align: 'left' };
    case 'classic': return { bg: `linear-gradient(180deg,#fffdf5,${theme.bg})`, fg: theme.ink, sub: '#5b4a2f', panel: '#ffffff', headingFont: serif, ornament: `<div style="text-align:center;color:${theme.accent};letter-spacing:8px;font-size:15px">◆ ◆ ◆</div>`, align: 'center', frame: `border:3px double ${theme.accent};outline:1px solid ${theme.primary};outline-offset:-12px` };
    case 'bold': return { bg: theme.primary, fg: '#ffffff', sub: theme.soft, panel: theme.accent, headingFont: sans, ornament: `<div style="height:10px;background:repeating-linear-gradient(45deg,${theme.accent} 0 16px,transparent 16px 32px)"></div>`, align: 'left' };
    case 'minimal': return { bg: '#ffffff', fg: '#111827', sub: '#6b7280', panel: theme.bg, headingFont: sans, ornament: `<div style="width:64px;height:4px;background:${theme.accent};border-radius:2px"></div>`, align: 'left' };
    case 'islamic': return { bg: `linear-gradient(180deg,${theme.primary},${theme.ink})`, fg: '#ffffff', sub: theme.soft, panel: '#fffdf5', panelFg: theme.ink, headingFont: serif, ornament: starPattern(theme.accent, 0.85), align: 'center', arch: true };
    case 'festive': return { bg: `linear-gradient(150deg,${theme.secondary},${theme.primary} 55%,${theme.accent} 140%)`, fg: '#ffffff', sub: 'rgba(255,255,255,.92)', panel: 'rgba(255,255,255,.16)', headingFont: sans, ornament: bunting(theme), align: 'center' };
    case 'corporate': return { bg: '#ffffff', fg: theme.ink, sub: '#475569', panel: theme.bg, headingFont: sans, ornament: `<div style="height:8px;background:linear-gradient(90deg,${theme.primary} 70%,${theme.accent} 70%)"></div>`, align: 'left', sidebar: theme.primary };
    default: throw new Error(styleKey);
  }
}

function buildDesign(spec, lang, styleKey, themeKey) {
  const [slug, titleEn, titleBn, kind, paper, orientation, w, h, keys] = spec;
  const theme = DESIGN_THEMES[themeKey];
  const sh = designShell(styleKey, theme, lang);
  const t = L[lang];
  const title = lang === 'bn' ? titleBn : titleEn;
  const label = (k) => esc(F[k][lang === 'bn' ? 1 : 0]);
  const has = (k) => keys.includes(k);
  const infoLines = (list, size = 13, lineHeight = 1.55) => list.filter(has).map((k) =>
    `<div style="font-size:${size}px;line-height:${lineHeight}"><span style="opacity:.75">${label(k)}:</span> <strong>${nl2br(k)}</strong></div>`).join('');
  const contactBar = (scale = 1) => `<div style="margin-top:auto;background:${theme.accent};color:#111827;font-weight:700;padding:${Math.round(10 * scale)}px ${Math.round(16 * scale)}px;border-radius:${Math.round(10 * scale)}px;text-align:center;font-size:${Math.round(15 * scale)}px">${has('phone') ? `${t.phone}: ${ph('phone')}` : ''}${has('business_address') ? ` &nbsp;•&nbsp; ${ph('business_address')}` : ''}</div>`;
  const headFont = `font-family:${sh.headingFont}`;
  let inner = '';

  if (kind === 'card') {
    inner = `<div style="display:flex;gap:14px;align-items:center">${logoMark(theme, styleKey === 'minimal' || styleKey === 'corporate' || styleKey === 'classic')}
      <div><div style="${headFont};font-size:23px;font-weight:800;line-height:1.15">${ph('business_name')}</div>
      <div style="color:${sh.sub};font-size:13px">${ph('tagline')}</div></div></div>
      <div style="margin-top:12px;font-size:17px;font-weight:700">${ph('owner_name')}</div>
      <div style="margin-top:6px">${infoLines(['phone', 'email', 'business_address'], 12)}</div>`;
  } else if (kind === 'id') {
    const orgKey = has('school_name') ? 'school_name' : 'business_name';
    const nameKey = has('student_name') ? 'student_name' : 'full_name';
    // A CR80 card is only 204 x 325 px: every size here is chosen so that
    // wrapped names and all info lines still fit.
    inner = `<div style="text-align:center"><div style="${headFont};font-size:15px;font-weight:800;line-height:1.2">${ph(orgKey)}</div>
      <div style="display:inline-block;margin-top:6px;background:${theme.accent};color:#111827;font-weight:800;font-size:9.5px;line-height:1.3;letter-spacing:${lang === 'en' ? 1 : 0}px;padding:3px 10px;border-radius:999px">${esc(title.toUpperCase())}</div>
      <div style="width:66px;height:80px;margin:9px auto 6px;border:2px dashed ${theme.accent};border-radius:10px;background:${sh.panel};display:flex;align-items:center;justify-content:center">
      <svg width="56" height="56" viewBox="0 0 64 64"><circle cx="32" cy="22" r="12" fill="${theme.secondary}"/><path d="M8 58c4-14 14-20 24-20s20 6 24 20z" fill="${theme.secondary}"/></svg></div>
      <div style="${headFont};font-size:16px;font-weight:800;line-height:1.2">${ph(nameKey)}</div>
      <div style="text-align:left;margin-top:7px">${infoLines(keys.filter((k) => k !== orgKey && k !== nameKey), 10.5, 1.4)}</div></div>`;
  } else if (kind === 'banner' || kind === 'poster' || kind === 'leaflet' || kind === 'signboard') {
    const S = Math.max(1, (w * 3.7795) / 640); // authored ~640px canvas -> physical size (banner 5.4x, poster 1.75x)
    const big = Math.round((kind === 'signboard' ? 44 : kind === 'banner' ? 58 : kind === 'leaflet' ? 34 : 46) * S);
    const orgKey = has('headline') ? (has('school_name') ? 'school_name' : has('business_name') ? 'business_name' : null) : null;
    inner = `<div style="text-align:${sh.align};flex:1;display:flex;flex-direction:column;justify-content:center;align-items:${sh.align === 'center' ? 'center' : 'stretch'}">
      ${orgKey ? `<div style="font-size:${Math.round(22 * S)}px;font-weight:700;letter-spacing:1px">${ph(orgKey)}</div>` : ''}
      <div style="${headFont};font-size:${big}px;font-weight:900;line-height:1.12;margin:10px 0;text-shadow:0 2px 10px rgba(0,0,0,.18)">${has('headline') ? ph('headline') : ph('business_name')}</div>
      ${has('sub_headline') ? `<div style="display:inline-block;background:${theme.accent};color:#111827;font-weight:800;font-size:${Math.round(20 * S)}px;padding:${Math.round(8 * S)}px ${Math.round(22 * S)}px;border-radius:999px">${ph('sub_headline')}</div>` : ''}
      ${has('services_list') ? `<div style="margin:16px auto;max-width:88%;background:${sh.panel};color:${sh.panelFg || sh.fg};border-radius:${Math.round(16 * S)}px;padding:${Math.round(14 * S)}px ${Math.round(20 * S)}px;font-size:${Math.round((kind === 'leaflet' ? 15 : 19) * S)}px;line-height:1.7;white-space:pre-line">${ph('services_list')}</div>` : ''}
      ${infoLines(['event_date', 'venue', 'host_name', 'owner_name', 'discount', 'tagline'], Math.round(17 * S))}
      </div>${contactBar(S)}`;
  } else if (kind === 'table' || kind === 'menu') {
    inner = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
      <div style="display:flex;gap:12px;align-items:center">${logoMark(theme, true)}<div><div style="${headFont};font-size:30px;font-weight:900;color:${styleKey === 'minimal' || styleKey === 'corporate' || styleKey === 'classic' ? theme.primary : sh.fg}">${ph('business_name')}</div>
      ${has('tagline') ? `<div style="color:${sh.sub}">${ph('tagline')}</div>` : ''}${has('headline') ? `<div style="font-weight:800;font-size:18px">${ph('headline')}</div>` : ''}
      <div style="color:${sh.sub};font-size:13px">${has('business_address') ? ph('business_address') : ''}${has('phone') ? ` • ${ph('phone')}` : ''}${has('email') ? ` • ${ph('email')}` : ''}</div></div></div>
      <div style="background:${theme.primary};color:#fff;border-radius:12px;padding:10px 16px;text-align:center"><div style="font-size:11px;letter-spacing:2px">${esc(title.toUpperCase())}</div>
      ${has('invoice_no') ? `<div style="font-weight:800">${ph('invoice_no')}</div>` : ''}${has('date') ? `<div style="font-size:12px">${ph('date')}</div>` : ''}</div></div>
      ${has('customer_name') ? `<div style="margin:12px 0;font-size:14px"><span style="opacity:.75">${label('customer_name')}:</span> <strong>${ph('customer_name')}</strong></div>` : ''}
      <div style="background:${sh.panel};color:${sh.panelFg || sh.fg};border:1.5px solid ${theme.secondary};border-radius:14px;padding:16px 18px;font-size:16px;line-height:2;white-space:pre-line;min-height:180px;flex:1">${ph(has('items_table') ? 'items_table' : 'services_list')}</div>
      ${has('total_amount') ? `<div style="display:flex;justify-content:flex-end;margin-top:12px"><div style="background:${theme.accent};color:#111827;font-weight:900;font-size:19px;padding:10px 20px;border-radius:10px">${t.total}: ৳ ${ph('total_amount')}</div></div>` : ''}
      ${infoLines(['amount_words', 'validity'], 13)}
      <div style="margin-top:auto;text-align:center;color:${sh.sub};font-size:12.5px">${kind === 'menu' ? t.thankYou : t.goodsNote}<br/>${t.thankYou}</div>`;
  } else if (kind === 'receipt') {
    inner = `<div style="text-align:center"><div style="display:flex;justify-content:center">${logoMark(theme, true)}</div><div style="${headFont};font-size:28px;font-weight:900">${ph('business_name')}</div>
      <div style="color:${sh.sub};font-size:13px">${ph('business_address')}</div>
      <div style="display:inline-block;margin:8px 0;background:${theme.accent};color:#111827;font-weight:900;letter-spacing:3px;padding:5px 22px;border-radius:999px">${esc(title.toUpperCase())}</div></div>
      <div style="display:flex;justify-content:space-between;font-size:13.5px"><span>${label('invoice_no')}: <strong>${ph('invoice_no')}</strong></span><span>${t.date}: <strong>${ph('date')}</strong></span></div>
      <p style="font-size:15.5px;line-height:1.8">${lang === 'bn' ? 'এতদ্বারা' : 'Received with thanks from'} <strong>${ph('customer_name')}</strong> ${lang === 'bn' ? 'এর নিকট থেকে' : 'the sum of'} <strong>৳ ${ph('total_amount')}</strong> (${ph('amount_words')}) ${lang === 'bn' ? 'বুঝিয়া পাইলাম।' : 'only.'}</p>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:auto"><div style="background:${theme.primary};color:#fff;font-weight:900;font-size:20px;padding:10px 18px;border-radius:10px">৳ ${ph('total_amount')}</div>
      <div style="text-align:center;font-size:13px">______________________<br/><strong>${ph('signatory_name')}</strong></div></div>`;
  } else if (kind === 'letterhead') {
    inner = `<div style="display:flex;gap:14px;align-items:center;border-bottom:4px solid ${theme.accent};padding-bottom:14px">${logoMark(theme, true)}
      <div><div style="${headFont};font-size:32px;font-weight:900;color:${theme.primary};line-height:1.1">${ph('business_name')}</div>
      <div style="color:${theme.secondary};font-weight:700">${ph('tagline')}</div>
      <div style="color:#475569;font-size:13px">${ph('business_address')} • ${t.phone}: ${ph('phone')} • ${ph('email')}</div></div></div>
      <div style="flex:1;background:repeating-linear-gradient(180deg,transparent 0 34px,${theme.soft} 34px 35px);margin:18px 4px;border-radius:8px"></div>
      <div style="background:${theme.primary};color:#fff;text-align:center;padding:9px;border-radius:8px;font-size:12.5px">${ph('business_address')} • ${ph('phone')} • ${ph('email')}</div>`;
  } else if (kind === 'form') {
    const formKeys = keys.filter((k) => !['school_name', 'business_address'].includes(k));
    inner = `<div style="text-align:center"><div style="${headFont};font-size:28px;font-weight:900;color:${styleKey === 'minimal' || styleKey === 'corporate' || styleKey === 'classic' ? theme.primary : sh.fg}">${ph('school_name')}</div>
      <div style="color:${sh.sub}">${ph('business_address')}</div>
      <div style="display:inline-block;margin:10px 0;background:${theme.accent};color:#111827;font-weight:900;letter-spacing:2px;padding:6px 26px;border-radius:999px">${esc(title.toUpperCase())}</div></div>
      <div style="background:${sh.panel};color:${sh.panelFg || sh.fg};border-radius:16px;padding:18px 22px">
      ${formKeys.map((k) => `<div style="display:flex;gap:10px;align-items:flex-end;margin:13px 0;font-size:15px"><span style="width:38%;font-weight:700">${label(k)}</span><span style="flex:1;border-bottom:1.5px dotted ${theme.secondary};min-height:20px">${ph(k)}</span></div>`).join('')}
      </div>
      <div style="display:flex;justify-content:space-between;margin-top:auto;font-size:13px"><span>______________________<br/>${lang === 'bn' ? 'অভিভাবকের স্বাক্ষর' : 'Guardian signature'}</span><span>______________________<br/>${lang === 'bn' ? 'প্রধান শিক্ষকের স্বাক্ষর' : 'Head teacher signature'}</span></div>`;
  } else if (kind === 'certificate') {
    inner = `<div style="text-align:center;height:100%;display:flex;flex-direction:column;justify-content:center">
      <div style="color:${theme.accent};letter-spacing:6px">✦ ✦ ✦</div>
      <div style="${headFont};font-size:34px;font-weight:900;letter-spacing:${lang === 'en' ? 2 : 0}px">${esc(title.toUpperCase())}</div>
      <div style="color:${sh.sub};font-size:15px;margin-top:4px">${ph('business_name')}</div>
      <p style="font-size:15px;margin:16px 0 4px">${lang === 'bn' ? 'এতদ্বারা প্রত্যয়ন করা যাচ্ছে যে' : 'This is to certify that'}</p>
      <div style="${headFont};font-size:36px;font-weight:900;color:${theme.accent};border-bottom:2px solid ${theme.accent};display:inline-block;padding:0 34px 4px">${ph('full_name')}</div>
      <p style="font-size:16px;line-height:1.7">${lang === 'bn' ? 'সফলভাবে সম্পন্ন করেছেন' : 'has successfully completed'} <strong>${ph('course_name')}</strong>${has('duration') ? ` (${ph('duration')})` : ''}.</p>
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:10px;font-size:13px">
        <span>${t.date}: ${ph('date')}<br/>${label('certificate_no')}: ${ph('certificate_no')}</span>${sealSvg(theme)}
        <span>______________________<br/><strong>${ph('signatory_name')}</strong>${has('signatory_title') ? `<br/>${ph('signatory_title')}` : ''}</span></div></div>`;
  } else if (kind === 'invitation') {
    inner = `<div style="text-align:center;height:100%;display:flex;flex-direction:column;justify-content:center">
      <div style="color:${theme.accent};font-size:26px">✦</div>
      <div style="${headFont};font-size:19px;letter-spacing:3px">${esc(title.toUpperCase())}</div>
      ${has('headline') ? `<div style="${headFont};font-size:30px;font-weight:900;margin:12px 0">${ph('headline')}</div>` : ''}
      ${has('bride_groom') ? `<div style="${headFont};font-size:38px;font-weight:900;line-height:1.25;margin:16px 0;color:${theme.accent}">${ph('bride_groom')}</div>` : ''}
      <div style="background:${sh.panel};color:${sh.panelFg || sh.fg};border-radius:16px;padding:16px;margin:14px 0">${infoLines(['event_date', 'venue', 'host_name'], 16)}</div>
      <div style="color:${sh.sub};font-size:13.5px">${lang === 'bn' ? 'আপনার উপস্থিতি একান্তভাবে কাম্য' : 'Your gracious presence is cordially requested'} • ${t.phone}: ${ph('phone')}</div></div>`;
  } else if (kind === 'coupon') {
    inner = `<div style="border:2.5px dashed ${theme.accent};border-radius:14px;padding:12px 16px;height:100%;box-sizing:border-box">
      <div style="display:flex;justify-content:space-between;align-items:center"><strong style="${headFont};font-size:17px">${ph('business_name')}</strong><span style="font-size:18px">✂</span></div>
      <div style="${headFont};font-size:40px;font-weight:900;color:${theme.accent};line-height:1.1">${ph('discount')}</div>
      <div style="font-size:13.5px">${ph('sub_headline')}</div>
      <div style="display:flex;justify-content:space-between;font-size:12px;margin-top:6px"><span>${label('validity')}: ${ph('validity')}</span><span>${t.phone}: ${ph('phone')}</span></div></div>`;
  } else if (kind === 'label') {
    inner = `<div style="display:flex;gap:12px;align-items:center;height:100%">${logoMark(theme, styleKey === 'minimal' || styleKey === 'corporate' || styleKey === 'classic')}
      <div style="flex:1"><div style="${headFont};font-size:21px;font-weight:900;line-height:1.2">${ph('product_name')}</div>
      <div style="font-size:13px;color:${sh.sub}">${ph('business_name')} • ${t.phone}: ${ph('phone')}</div></div>
      <div style="background:${theme.accent};color:#111827;border-radius:50%;width:64px;height:64px;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:15px;text-align:center">৳${ph('price')}</div></div>`;
  } else if (kind === 'calendar') {
    const months = lang === 'bn'
      ? ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর']
      : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    inner = `<div style="text-align:center"><div style="${headFont};font-size:34px;font-weight:900">${ph('business_name')}</div>
      <div style="color:${sh.sub}">${ph('tagline')}</div>
      <div style="${headFont};font-size:96px;font-weight:900;line-height:1;color:${theme.accent}">${ph('year')}</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:16px 0">
      ${months.map((m) => `<div style="background:${sh.panel};color:${sh.panelFg || sh.fg};border-top:4px solid ${theme.accent};border-radius:10px;padding:14px 6px;font-weight:800;font-size:17px">${m}</div>`).join('')}</div></div>${contactBar()}`;
  } else {
    throw new Error(`Unknown design kind ${kind}`);
  }

  const archWrap = sh.arch && h > 100
    ? `<div style="background:${sh.panel};color:${sh.panelFg};border:2px solid ${theme.accent};border-radius:999px 999px 22px 22px;padding:34px 26px 22px;flex:1;display:flex;flex-direction:column;justify-content:center">${inner}</div>`
    : inner;
  // Scale authored px sizes to physical paper (A4 1.24x, certificate 1.75x);
  // banner/poster kinds already scale via S above.
  const K = ['banner','poster','leaflet','signboard'].includes(kind) ? 1 : Math.max(1, (w * 3.7795) / 640);
  const scalePx = (s) => K <= 1.05 ? s : s.replace(/(\d+(?:\.\d+)?)px/g, (_, n) => `${Math.round(parseFloat(n) * K * 10) / 10}px`);
  const body = scalePx(`<div class="design design-${styleKey} design-${kind}" style="background:${sh.bg};color:${sh.fg};${sh.frame || ''}${sh.sidebar ? `border-left:14px solid ${sh.sidebar};` : ''}">
<div style="height:${h <= 60 || kind === 'id' ? 16 : h <= 90 ? 24 : 54}px;overflow:hidden;flex:none">${sh.ornament}</div>
<div style="padding:${kind === 'card' || kind === 'coupon' || kind === 'label' ? '10px 16px' : kind === 'id' ? '6px 14px' : '20px 26px'};flex:1;display:flex;flex-direction:column;box-sizing:border-box">${archWrap}</div>
</div>`);
  const style = `@page{size:${w}mm ${h}mm;margin:0}body{margin:0;font-family:${lang === 'bn' ? `'Hind Siliguri'` : `Montserrat,'Hind Siliguri'`},sans-serif}.design{width:${w}mm;height:${h}mm;overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;position:relative}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}`;
  return { body, keys, style, paper, orientation, widthMm: w, heightMm: h };
}

// ==================================================================== MAIN
const templates = [];
function add(tpl) { templates.push(tpl); }

function docTemplate({ category, spec, lang, styleKey, variantKey, built, paper = 'A4', orientation = 'portrait', margins }) {
  const [sub, titleEn, titleBn] = spec;
  const styleLabel = DOC_STYLES[styleKey][lang];
  const variantLabel = category === 'cv' ? CV_FOCUS[variantKey][lang] : VARIANTS[variantKey][lang];
  const baseTitle = lang === 'bn' ? titleBn : titleEn;
  const font = lang === 'bn' ? 'Hind Siliguri' : 'Times New Roman';
  const m = margins || (paper === 'Legal'
    ? { top: 25, right: 22, bottom: 25, left: 28 }
    : { top: 20, right: 20, bottom: 20, left: 25 });
  add({
    slug: `${category}-${sub}-${lang}-${styleKey}-${variantKey}`,
    category, subcategory: sub, language: lang,
    title: `${baseTitle} — ${styleLabel} (${variantLabel})`,
    description: lang === 'bn'
      ? `${baseTitle}ের পেশাদার ${styleLabel} ফরম্যাট (${variantLabel})। ${paper} কাগজে ছাপার উপযোগী, তথ্য বসালেই প্রস্তুত।`
      : `Professional ${DOC_STYLES[styleKey].en.toLowerCase()} ${titleEn.toLowerCase()} format (${CV_FOCUS[variantKey]?.en || VARIANTS[variantKey].en}). Ready to print on ${paper} after filling the fields.`,
    fields: fieldsFor(lang, built.keys).map((f) => (built.suggested?.[f.key] ? { ...f, defaultValue: built.suggested[f.key] } : f)),
    body: built.body,
    style: pageStyle(DOC_STYLES[styleKey].css(`'${font}'`) + (built.css ?? ''), paper, orientation, m, `'${font}'`),
    paper, orientation, margins: m, font,
    active: true, version: 1, source: 'builtin',
  });
}

for (const lang of ['bn', 'en']) {
  for (const spec of CV_PROFESSIONS)
    for (const styleKey of Object.keys(DOC_STYLES))
      for (const focusKey of Object.keys(CV_FOCUS))
        docTemplate({ category: 'cv', spec, lang, styleKey, variantKey: focusKey, built: buildCv(spec, lang, styleKey, focusKey) });

  const docSets = [
    ['application', APPLICATIONS, buildApplication, 'A4'],
    ['letter', LETTERS, buildLetter, 'A4'],
    ['legal', LEGAL, buildLegal, 'Legal'],
    ['official', OFFICIAL, buildOfficial, 'A4'],
  ];
  for (const [category, specs, builder, paper] of docSets)
    for (const spec of specs)
      for (const styleKey of Object.keys(DOC_STYLES))
        for (const variantKey of Object.keys(VARIANTS))
          docTemplate({ category, spec, lang, styleKey, variantKey, built: builder(spec, lang, styleKey, variantKey), paper });

  for (const spec of DESIGN_TYPES)
    for (const styleKey of Object.keys(DESIGN_STYLES))
      for (const themeKey of Object.keys(DESIGN_THEMES)) {
        const built = buildDesign(spec, lang, styleKey, themeKey);
        const [sub, titleEn, titleBn] = spec;
        const baseTitle = lang === 'bn' ? titleBn : titleEn;
        const font = lang === 'bn' ? 'Hind Siliguri'
          : (styleKey === 'classic' || styleKey === 'islamic') ? 'Playfair Display' : 'Montserrat';
        add({
          slug: `design-${sub}-${lang}-${styleKey}-${themeKey}`,
          category: 'design', subcategory: sub, language: lang,
          title: `${baseTitle} — ${DESIGN_STYLES[styleKey][lang]} (${DESIGN_THEMES[themeKey][lang]})`,
          description: lang === 'bn'
            ? `${baseTitle}ের ${DESIGN_STYLES[styleKey].bn} ডিজাইন, ${DESIGN_THEMES[themeKey].bn} রঙের থিম। সঠিক মাপ ${built.widthMm}×${built.heightMm} মিমি, ছাপার জন্য প্রস্তুত।`
            : `${DESIGN_STYLES[styleKey].en} ${titleEn.toLowerCase()} design in ${DESIGN_THEMES[themeKey].en} theme. Exact print size ${built.widthMm}×${built.heightMm}mm, print-ready.`,
          fields: fieldsFor(lang, built.keys).map((f) => {
            const HEADLINES = { 'banner-eid': ['Eid Mubarak!', 'ঈদ মোবারক!'], 'banner-admission': ['Admission Open!', 'ভর্তি চলছে!'], 'banner-waaz-mahfil': ['Waaz Mahfil', 'ওয়াজ মাহফিল'], 'poster-coaching': ['Admission Open!', 'ভর্তি চলছে!'], 'poster-event': ['Grand Event!', 'বিশেষ অনুষ্ঠান!'], 'invitation-milad': ['Milad & Doa Mahfil', 'মিলাদ ও দোয়া মাহফিল'] };
            return f.key === 'headline' && HEADLINES[sub] ? { ...f, placeholder: HEADLINES[sub][lang === 'bn' ? 1 : 0] } : f;
          }),
          body: built.body, style: built.style,
          paper: built.paper, orientation: built.orientation,
          margins: { top: 0, right: 0, bottom: 0, left: 0 }, font,
          active: true, version: 1, source: 'builtin',
        });
      }
}

// ------------------------------------------------------------- self-checks
const errors = [];
const slugs = new Set(); const bodies = new Set(); const titles = new Set();
for (const tpl of templates) {
  if (slugs.has(tpl.slug)) errors.push(`duplicate slug ${tpl.slug}`);
  slugs.add(tpl.slug);
  // Job CVs may share a layout; what differs is the wording they start with.
  const content = tpl.body + tpl.fields.map((f) => f.defaultValue ?? '').join('|');
  if (bodies.has(content)) errors.push(`duplicate body ${tpl.slug}`);
  bodies.add(content);
  const titleKey = `${tpl.language}|${tpl.title}`;
  if (titles.has(titleKey)) errors.push(`duplicate title ${titleKey}`);
  titles.add(titleKey);
  const fieldKeys = new Set(tpl.fields.map((f) => f.key));
  if (fieldKeys.size !== tpl.fields.length) errors.push(`duplicate field key in ${tpl.slug}`);
  for (const m of tpl.body.matchAll(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g)) {
    if (!fieldKeys.has(m[1])) errors.push(`${tpl.slug}: placeholder {{${m[1]}}} has no field`);
  }
  for (const f of tpl.fields) {
    if (!tpl.body.includes(`{{${f.key}}}`)) errors.push(`${tpl.slug}: field ${f.key} never used in body`);
    if (!f.label || !f.type) errors.push(`${tpl.slug}: field ${f.key} missing label/type`);
  }
  if (/lorem/i.test(tpl.body)) errors.push(`${tpl.slug}: lorem ipsum found`);
}
if (templates.length < 4000) errors.push(`only ${templates.length} templates (<4000)`);
if (errors.length) {
  console.error(`Generator self-check FAILED (${errors.length}):\n` + errors.slice(0, 30).join('\n'));
  process.exit(1);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(templates) + '\n');

const byCat = {}; const byLang = {}; const byCatLang = {};
for (const tpl of templates) {
  byCat[tpl.category] = (byCat[tpl.category] || 0) + 1;
  byLang[tpl.language] = (byLang[tpl.language] || 0) + 1;
  const k = `${tpl.category}/${tpl.language}`;
  byCatLang[k] = (byCatLang[k] || 0) + 1;
}
console.log(`Wrote ${templates.length} templates to ${OUT}`);
console.log('By category:', byCat);
console.log('By language:', byLang);
console.log('By category/language:', byCatLang);
