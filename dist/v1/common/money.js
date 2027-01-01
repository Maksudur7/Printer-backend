"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isDecimalLike = isDecimalLike;
exports.toPaisa = toPaisa;
exports.fromPaisa = fromPaisa;
exports.money = money;
exports.moneyString = moneyString;
exports.addMoney = addMoney;
exports.subMoney = subMoney;
exports.mulQty = mulQty;
exports.mulRate = mulRate;
exports.percentOf = percentOf;
exports.compareMoney = compareMoney;
exports.moneyEquals = moneyEquals;
exports.moneyCovers = moneyCovers;
exports.decimalsToNumbers = decimalsToNumbers;
function isDecimalLike(v) {
    if (!v || typeof v !== 'object')
        return false;
    const o = v;
    return (Array.isArray(o.d) &&
        typeof o.e === 'number' &&
        typeof o.s === 'number' &&
        typeof v.toFixed === 'function');
}
function toPaisa(value) {
    if (value === null || value === undefined)
        return 0;
    const raw = String(value).trim();
    if (!raw)
        return 0;
    const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(raw);
    if (!m || (m[2] === '' && !m[3]))
        return 0;
    const sign = m[1] === '-' ? -1 : 1;
    const intPart = m[2] || '0';
    let frac = m[3] || '';
    const exp = m[4] ? parseInt(m[4], 10) : 0;
    let digits = intPart + frac;
    let point = intPart.length + exp;
    if (point <= 0) {
        digits = '0'.repeat(-point) + digits;
        point = 0;
    }
    else if (point > digits.length) {
        digits = digits + '0'.repeat(point - digits.length);
    }
    const whole = digits.slice(0, point) || '0';
    frac = digits.slice(point);
    const paisaDigits = (frac + '00').slice(0, 2);
    let paisa = parseInt(whole, 10) * 100 + parseInt(paisaDigits, 10);
    if (frac.length > 2 && frac[2] >= '5')
        paisa += 1;
    return sign * paisa;
}
function fromPaisa(paisa) {
    return Math.round(paisa) / 100;
}
function money(value) {
    return fromPaisa(toPaisa(value));
}
function moneyString(value) {
    const paisa = toPaisa(value);
    const sign = paisa < 0 ? '-' : '';
    const abs = Math.abs(paisa);
    return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
function addMoney(...values) {
    return fromPaisa(values.reduce((sum, v) => sum + toPaisa(v), 0));
}
function subMoney(a, b) {
    return fromPaisa(toPaisa(a) - toPaisa(b));
}
function mulQty(unitPrice, qty) {
    const q = Math.floor(Number(qty)) || 0;
    return fromPaisa(toPaisa(unitPrice) * q);
}
function mulRate(amount, multiplier) {
    const paisa = toPaisa(amount);
    const raw = String(multiplier ?? '0').trim();
    const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(raw);
    if (!m)
        return 0;
    const sign = m[1] === '-' ? -1 : 1;
    const frac = m[3] || '';
    const numerator = parseInt((m[2] || '0') + frac || '0', 10);
    const denominator = 10 ** frac.length;
    const product = paisa * numerator;
    const rounded = Math.floor((Math.abs(product) * 2 + denominator) / (2 * denominator));
    return fromPaisa(sign * (product < 0 ? -rounded : rounded));
}
function percentOf(amount, percent) {
    const basisPoints = toPaisa(percent);
    const product = toPaisa(amount) * basisPoints;
    const rounded = Math.floor((Math.abs(product) * 2 + 10000) / 20000);
    return fromPaisa(product < 0 ? -rounded : rounded);
}
function compareMoney(a, b) {
    const d = toPaisa(a) - toPaisa(b);
    return d === 0 ? 0 : d > 0 ? 1 : -1;
}
function moneyEquals(a, b) {
    return toPaisa(a) === toPaisa(b);
}
function moneyCovers(paid, total) {
    return toPaisa(total) > 0 && toPaisa(paid) + 1 >= toPaisa(total);
}
function decimalsToNumbers(value) {
    if (isDecimalLike(value))
        return money(value);
    if (Array.isArray(value))
        return value.map(decimalsToNumbers);
    if (value && typeof value === 'object') {
        if (value instanceof Date || Buffer.isBuffer(value))
            return value;
        const proto = Object.getPrototypeOf(value);
        if (proto !== Object.prototype && proto !== null)
            return value;
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            out[k] = decimalsToNumbers(v);
        }
        return out;
    }
    return value;
}
//# sourceMappingURL=money.js.map