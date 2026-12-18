import {
  addMoney,
  compareMoney,
  decimalsToNumbers,
  fromPaisa,
  money,
  moneyCovers,
  moneyEquals,
  moneyString,
  mulQty,
  mulRate,
  percentOf,
  subMoney,
  toPaisa,
} from './money';

describe('money (exact paisa arithmetic)', () => {
  it('parses taka to paisa without float error', () => {
    expect(toPaisa(40)).toBe(4000);
    expect(toPaisa('40.00')).toBe(4000);
    expect(toPaisa(2.5)).toBe(250);
    expect(toPaisa('2.675')).toBe(268); // half-up
    expect(toPaisa(2.675)).toBe(268);
    expect(toPaisa('0.1')).toBe(10);
    expect(toPaisa(null)).toBe(0);
    expect(toPaisa(undefined)).toBe(0);
    expect(toPaisa('garbage')).toBe(0);
    expect(toPaisa('-12.34')).toBe(-1234);
    expect(toPaisa({ toString: () => '123.45' })).toBe(12345);
  });

  it('classic float traps are exact', () => {
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(subMoney(0.3, 0.1)).toBe(0.2);
    expect(mulQty(2.5, 100)).toBe(250);
    expect(mulQty(19.99, 3)).toBe(59.97);
    expect(money(1.005)).toBe(1.01);
    expect(fromPaisa(4000)).toBe(40);
  });

  it('multipliers are exact rationals', () => {
    expect(mulRate(2.5, 1.3)).toBe(3.25); // LEGAL paper
    expect(mulRate(50, 1.6)).toBe(80); // double side
    expect(mulRate(30, 1.5)).toBe(45); // colour document
    expect(mulRate(20, 0.6)).toBe(12); // stamp preset
    expect(mulRate(20, 1.6)).toBe(32); // 8 passport
    expect(mulRate(33.33, 1.5)).toBe(50); // 49.995 -> 50.00 half-up
  });

  it('commission percent is exact to the paisa', () => {
    expect(percentOf(1000, 15)).toBe(150);
    expect(percentOf(47.5, 15)).toBe(7.13); // 7.125 -> 7.13
    expect(percentOf(100, 1.85)).toBe(1.85);
    expect(percentOf(0, 15)).toBe(0);
  });

  it('comparisons and coverage', () => {
    expect(moneyEquals('40.00', 40)).toBe(true);
    expect(compareMoney(40.01, 40)).toBe(1);
    expect(compareMoney(39.99, 40)).toBe(-1);
    expect(moneyCovers(39.99, 40)).toBe(true); // 1 paisa tolerance
    expect(moneyCovers(39.98, 40)).toBe(false);
    expect(moneyCovers(40, 0)).toBe(false);
  });

  it('moneyString formats gateways amounts', () => {
    expect(moneyString(40)).toBe('40.00');
    expect(moneyString('2.5')).toBe('2.50');
    expect(moneyString(0)).toBe('0.00');
  });

  it('decimalsToNumbers converts Decimal-like values deeply', () => {
    const dec = (s: string) => ({
      d: [1],
      e: 1,
      s: 1,
      toFixed: () => s,
      toString: () => s,
    });
    const out = decimalsToNumbers({
      totalAmount: dec('40.00'),
      nested: [{ amount: dec('2.50') }],
      when: new Date(0),
      name: 'x',
    }) as any;
    expect(out.totalAmount).toBe(40);
    expect(out.nested[0].amount).toBe(2.5);
    expect(out.when instanceof Date).toBe(true);
    expect(out.name).toBe('x');
  });
});
