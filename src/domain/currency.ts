/**
 * Pure JS Indian numbering & INR formatting utilities.
 * Independent of Hermes Intl.NumberFormat / toLocaleString behavior.
 */

function expandScientificDecimal(raw: string): string {
  const match = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(raw);
  if (!match) {
    return raw;
  }
  const intDigits = match[1];
  const fracDigits = match[2] ?? '';
  const exponent = Number.parseInt(match[3], 10);
  const digits = `${intDigits}${fracDigits}`;
  const newDotPos = intDigits.length + exponent;

  if (newDotPos <= 0) {
    return `0.${'0'.repeat(-newDotPos)}${digits}`;
  }
  if (newDotPos >= digits.length) {
    return `${digits}${'0'.repeat(newDotPos - digits.length)}`;
  }
  return `${digits.slice(0, newDotPos)}.${digits.slice(newDotPos)}`;
}

export function formatIndianNumber(value: number): string {
  if (!Number.isFinite(value) || value === 0) {
    return '0';
  }

  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const rawStr = abs.toString();
  const raw =
    rawStr.includes('e') || rawStr.includes('E')
      ? expandScientificDecimal(rawStr)
      : rawStr;
  const [integerPart, decimalPart] = raw.split('.');

  let grouped = integerPart;
  if (integerPart.length > 3) {
    const lastThree = integerPart.slice(-3);
    const leading = integerPart.slice(0, -3);
    grouped = `${leading.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}`;
  }

  return decimalPart && decimalPart.length > 0
    ? `${sign}${grouped}.${decimalPart}`
    : `${sign}${grouped}`;
}

export function formatINR(value: number): string {
  if (!Number.isFinite(value) || value === 0) {
    return '₹0';
  }
  if (value < 0) {
    return `-₹${formatIndianNumber(Math.abs(value))}`;
  }
  return `₹${formatIndianNumber(value)}`;
}

export function formatCompactINR(value: number): string {
  if (!Number.isFinite(value) || value === 0) {
    return '₹0';
  }

  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (abs >= 10_000_000) {
    const rounded = Math.round(abs / 100_000) / 100;
    return `${sign}₹${rounded.toFixed(2)}Cr`;
  }
  if (abs >= 100_000) {
    const rounded = Math.round(abs / 1_000) / 100;
    return `${sign}₹${rounded.toFixed(2)}L`;
  }
  if (abs >= 1_000) {
    const rounded = Math.round(abs / 100) / 10;
    return `${sign}₹${rounded.toFixed(1)}K`;
  }

  return `${sign}₹${formatIndianNumber(Math.round(abs))}`;
}

export function formatChartAxisTick(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0k';
  }
  if (value >= 100_000) {
    const rounded = Math.round(value / 10_000) / 10;
    return `${rounded.toFixed(1)}L`;
  }
  return `${Math.round(value / 1_000)}k`;
}

export function sanitizeNumericInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) {
    return cleaned;
  }
  return `${parts[0]}.${parts.slice(1).join('')}`;
}

export function parseIndianNumber(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('-') || /\(.*\)/.test(trimmed)) {
    return 0;
  }
  const sanitized = sanitizeNumericInput(trimmed);
  if (!sanitized || sanitized === '.') {
    return 0;
  }
  const parsed = Number.parseFloat(sanitized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}
