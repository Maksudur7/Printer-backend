"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.convertBanglaDigitsToEnglish = convertBanglaDigitsToEnglish;
exports.normalizeBdPhoneNumber = normalizeBdPhoneNumber;
exports.maskPhoneNumber = maskPhoneNumber;
exports.hashCustomerPin = hashCustomerPin;
exports.verifyCustomerPin = verifyCustomerPin;
const common_1 = require("@nestjs/common");
const bcrypt = __importStar(require("bcrypt"));
const BANGLA_TO_ENGLISH_DIGITS = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9',
};
function convertBanglaDigitsToEnglish(input) {
    return input.replace(/[০-৯]/g, (digit) => BANGLA_TO_ENGLISH_DIGITS[digit] || digit);
}
function normalizeBdPhoneNumber(rawPhone) {
    if (!rawPhone || typeof rawPhone !== 'string') {
        throw new common_1.BadRequestException('মোবাইল নম্বর প্রদান করা আবশ্যক');
    }
    const englishDigits = convertBanglaDigitsToEnglish(rawPhone.trim());
    let digits = englishDigits.replace(/\D/g, '');
    if (digits.startsWith('880')) {
        digits = digits.slice(2);
    }
    else if (digits.startsWith('88')) {
        digits = digits.slice(2);
    }
    if (digits.length === 10 && digits.startsWith('1')) {
        digits = '0' + digits;
    }
    const BD_PHONE_REGEX = /^01[3-9]\d{8}$/;
    if (!BD_PHONE_REGEX.test(digits)) {
        throw new common_1.BadRequestException(`ভুল মোবাইল নম্বর (${rawPhone})। সঠিক ১১ ডিজিটের নম্বর দিন।`);
    }
    return digits;
}
function maskPhoneNumber(phone) {
    if (phone.length !== 11)
        return phone;
    return `${phone.slice(0, 3)}****${phone.slice(7)}`;
}
async function hashCustomerPin(rawPin) {
    if (!/^\d{4}$/.test(rawPin)) {
        throw new common_1.BadRequestException('পিন অবশ্যই ৪ সংখ্যার হতে হবে');
    }
    return bcrypt.hash(rawPin, 10);
}
async function verifyCustomerPin(rawPin, hash) {
    return bcrypt.compare(rawPin, hash);
}
//# sourceMappingURL=phone.util.js.map