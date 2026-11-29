import {
  formatChartAxisTick,
  formatCompactINR,
  formatINR,
  formatIndianNumber,
  parseIndianNumber,
  sanitizeNumericInput,
} from '../currency';

describe('currency engine', () => {
  describe('formatIndianNumber', () => {
    it('formats zero, negative zero, and non-finite inputs safely', () => {
      expect(formatIndianNumber(0)).toBe('0');
      expect(formatIndianNumber(-0)).toBe('0');
      expect(formatIndianNumber(Number.NaN)).toBe('0');
      expect(formatIndianNumber(Number.POSITIVE_INFINITY)).toBe('0');
      expect(formatIndianNumber(Number.NEGATIVE_INFINITY)).toBe('0');
    });

    it('applies Indian 3-then-2 digit grouping across boundaries', () => {
      expect(formatIndianNumber(999)).toBe('999');
      expect(formatIndianNumber(1000)).toBe('1,000');
      expect(formatIndianNumber(12345)).toBe('12,345');
      expect(formatIndianNumber(123456)).toBe('1,23,456');
      expect(formatIndianNumber(1234567)).toBe('12,34,567');
      expect(formatIndianNumber(123456789)).toBe('12,34,56,789');
    });

    it('preserves negative signs and decimal fractions', () => {
      expect(formatIndianNumber(-5080)).toBe('-5,080');
      expect(formatIndianNumber(1234.56)).toBe('1,234.56');
      expect(formatIndianNumber(-123456.75)).toBe('-1,23,456.75');
    });

    it('formats scientific-notation numbers and large finite numbers without corrupting exponents', () => {
      expect(formatIndianNumber(1e-7)).toBe('0.0000001');
      expect(formatIndianNumber(-1e-7)).toBe('-0.0000001');
      expect(formatIndianNumber(1e21)).toBe('1,00,00,00,00,00,00,00,00,00,000');
      expect(formatIndianNumber(999999999999999)).toBe('99,99,99,99,99,99,999');
    });
  });

  describe('formatINR', () => {
    it('prefixes rupee symbol cleanly for positive, negative, and invalid values', () => {
      expect(formatINR(28000)).toBe('₹28,000');
      expect(formatINR(-12500)).toBe('-₹12,500');
      expect(formatINR(0)).toBe('₹0');
      expect(formatINR(Number.NaN)).toBe('₹0');
    });
  });

  describe('formatCompactINR', () => {
    it('formats crores, lakhs, thousands, and sub-thousand amounts accurately', () => {
      expect(formatCompactINR(344500)).toBe('₹3.45L');
      expect(formatCompactINR(344000)).toBe('₹3.44L');
      expect(formatCompactINR(25650)).toBe('₹25.7K');
      expect(formatCompactINR(850)).toBe('₹850');
      expect(formatCompactINR(15000000)).toBe('₹1.50Cr');
      expect(formatCompactINR(-250000)).toBe('-₹2.50L');
      expect(formatCompactINR(Number.NaN)).toBe('₹0');
      expect(formatCompactINR(0)).toBe('₹0');
    });
  });

  describe('formatChartAxisTick', () => {
    it('formats chart Y-axis ticks for zero, thousands, and lakhs', () => {
      expect(formatChartAxisTick(0)).toBe('0k');
      expect(formatChartAxisTick(-100)).toBe('0k');
      expect(formatChartAxisTick(Number.NaN)).toBe('0k');
      expect(formatChartAxisTick(50000)).toBe('50k');
      expect(formatChartAxisTick(340000)).toBe('3.4L');
    });
  });

  describe('sanitizeNumericInput & parseIndianNumber', () => {
    it('strips non-numeric chars and preserves digits after extra decimal points', () => {
      expect(sanitizeNumericInput('₹1,23,456.50')).toBe('123456.50');
      expect(sanitizeNumericInput('12.3.4')).toBe('12.34');
      expect(sanitizeNumericInput('abc')).toBe('');
    });

    it('parses valid Indian formatted numbers and rejects negative/empty/invalid inputs', () => {
      expect(parseIndianNumber('₹1,23,456.50')).toBe(123456.5);
      expect(parseIndianNumber('12.3.4')).toBe(12.34);
      expect(parseIndianNumber('')).toBe(0);
      expect(parseIndianNumber('   ')).toBe(0);
      expect(parseIndianNumber('abc')).toBe(0);
      expect(parseIndianNumber('-500')).toBe(0);
      expect(parseIndianNumber('₹-500')).toBe(0);
      expect(parseIndianNumber('₹ -1,000')).toBe(0);
      expect(parseIndianNumber('(-500)')).toBe(0);
      expect(parseIndianNumber('(500)')).toBe(0);
      expect(parseIndianNumber('-₹500')).toBe(0);
      expect(parseIndianNumber('Infinity')).toBe(0);
      expect(parseIndianNumber('.')).toBe(0);
    });
  });
});
