import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { X } from 'lucide-react-native';
import { parseIndianNumber, sanitizeNumericInput } from '../../domain/currency';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import type { ExpenseCategory } from '../../types/domain';
import { useToast } from '../ToastBanner';
import type { ModalRendererProps } from './ModalContext';

const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'Maintenance',
  'Electricity',
  'Repairs',
  'Operations',
];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function getDaysInMonth(month: number, year: number): number {
  if (month === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return isLeap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

function buildDefaultExpenseDate(month: number, year: number): string {
  const safeMonth =
    Number.isFinite(month) && month >= 1 && month <= 12 ? Math.floor(month) : 11;
  const safeYear = Number.isFinite(year) ? Math.floor(year) : 2026;
  const maxDay = getDaysInMonth(safeMonth, safeYear);
  const currentDay = Math.min(new Date().getDate(), maxDay);
  return `${safeYear}-${pad2(safeMonth)}-${pad2(Math.max(1, currentDay))}`;
}

function isValidCalendarDate(iso: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) {
    return false;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > getDaysInMonth(month, year)) {
    return false;
  }
  return true;
}

export function AddExpenseSheet({
  payload,
  onClose,
}: ModalRendererProps<'add_expense'>): React.JSX.Element {
  const {
    snapshot,
    activeMonth,
    activeYear,
    logExpense,
    isSubmitting,
    error,
    getLastError,
  } = usePortfolioStore();
  const { showToast } = useToast();

  const defaultDate = useMemo(
    () => buildDefaultExpenseDate(activeMonth, activeYear),
    [activeMonth, activeYear],
  );

  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Maintenance');
  const [propertyId, setPropertyId] = useState<string | null>(
    payload?.propertyId ?? null,
  );
  const [expenseDate, setExpenseDate] = useState(defaultDate);
  const [validationError, setValidationError] = useState<string | null>(null);
  const submitLockRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const properties = snapshot?.properties ?? [];

  const handleAmountChange = (raw: string) => {
    setValidationError(null);
    if (raw.trim().startsWith('-')) {
      setAmountText(`-${sanitizeNumericInput(raw)}`);
      return;
    }
    setAmountText(sanitizeNumericInput(raw));
  };

  const handleSave = async () => {
    if (submitLockRef.current || isSubmitting) {
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError('Enter an expense description.');
      return;
    }

    const parsedAmount = parseIndianNumber(amountText);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 50) {
      setValidationError('Amount must be at least ₹50.');
      return;
    }

    const trimmedDate = expenseDate.trim();
    if (!isValidCalendarDate(trimmedDate)) {
      setValidationError('Enter a valid date in YYYY-MM-DD format.');
      return;
    }

    submitLockRef.current = true;
    setValidationError(null);

    try {
      const created = await logExpense({
        propertyId,
        title: trimmedTitle,
        category,
        amount: parsedAmount,
        expenseDate: trimmedDate,
      });

      if (!isMountedRef.current) {
        return;
      }

      if (created) {
        showToast('Expense added to ledger');
        onClose();
      } else {
        setValidationError(getLastError() ?? error ?? 'Unable to save expense.');
      }
    } finally {
      submitLockRef.current = false;
    }
  };

  return (
    <View testID="add-expense-sheet" style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Log Property Expense</Text>
        <Pressable
          testID="modal-close-button"
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={8}
          onPress={onClose}
          style={styles.closeButton}
        >
          <X size={16} color={THEME.colors.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Description</Text>
        <TextInput
          value={title}
          onChangeText={(text) => {
            setValidationError(null);
            setTitle(text);
          }}
          placeholder="e.g., Water Tank Cleaning"
          placeholderTextColor={THEME.colors.textMuted}
          style={styles.input}
        />
      </View>

      <View style={styles.rowFields}>
        <View style={[styles.fieldGroup, styles.flexField]}>
          <Text style={styles.fieldLabel}>Amount (₹)</Text>
          <TextInput
            value={amountText}
            onChangeText={handleAmountChange}
            placeholder="2500"
            placeholderTextColor={THEME.colors.textMuted}
            keyboardType="decimal-pad"
            style={[styles.input, styles.numericInput]}
          />
        </View>

        <View style={[styles.fieldGroup, styles.flexField]}>
          <Text style={styles.fieldLabel}>Date</Text>
          <TextInput
            value={expenseDate}
            onChangeText={(text) => {
              setValidationError(null);
              setExpenseDate(text);
            }}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={THEME.colors.textMuted}
            style={[styles.input, styles.numericInput]}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Category</Text>
        <View style={styles.pillWrap}>
          {EXPENSE_CATEGORIES.map((cat) => {
            const isActive = category === cat;
            return (
              <Pressable
                key={cat}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                onPress={() => setCategory(cat)}
                style={[styles.pill, isActive && styles.pillLavenderActive]}
              >
                <Text
                  style={[
                    styles.pillText,
                    isActive && styles.pillTextDark,
                  ]}
                >
                  {cat}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Property</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.propertyRow}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: propertyId === null }}
            onPress={() => setPropertyId(null)}
            style={[
              styles.pill,
              propertyId === null && styles.pillLimeActive,
            ]}
          >
            <Text
              style={[
                styles.pillText,
                propertyId === null && styles.pillTextDark,
              ]}
            >
              All Properties
            </Text>
          </Pressable>

          {properties.map((prop) => {
            const isActive = propertyId === prop.id;
            return (
              <Pressable
                key={prop.id}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                onPress={() => setPropertyId(prop.id)}
                style={[styles.pill, isActive && styles.pillLimeActive]}
              >
                <Text
                  style={[
                    styles.pillText,
                    isActive && styles.pillTextDark,
                  ]}
                >
                  {prop.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {validationError ? (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {validationError}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={isSubmitting}
        onPress={() => void handleSave()}
        style={[styles.saveButton, isSubmitting && styles.buttonDisabled]}
      >
        <Text style={styles.saveButtonText}>Save Expense</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: THEME.spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  title: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 16,
    color: THEME.colors.textWhite,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldGroup: {
    gap: THEME.spacing.xs,
  },
  rowFields: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
  },
  flexField: {
    flex: 1,
    minWidth: 0,
  },
  fieldLabel: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  input: {
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 10,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  numericInput: {
    ...THEME.fonts.tabular,
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: THEME.spacing.sm,
  },
  propertyRow: {
    gap: THEME.spacing.sm,
    paddingVertical: THEME.spacing.xxs,
  },
  pill: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 7,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  pillLavenderActive: {
    backgroundColor: THEME.colors.accentLavender,
    borderColor: THEME.colors.accentLavender,
  },
  pillLimeActive: {
    backgroundColor: THEME.colors.accentLime,
    borderColor: THEME.colors.accentLime,
  },
  pillText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.textSilver,
  },
  pillTextDark: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.bgPhone,
  },
  errorText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.accentPink,
  },
  saveButton: {
    width: '100%',
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: THEME.spacing.md,
  },
  saveButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 13,
    color: THEME.colors.bgPhone,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
