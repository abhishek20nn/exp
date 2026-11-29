import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import ViewShot, { captureRef, type ViewShotRef } from 'react-native-view-shot';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Plus,
  Share2,
  X,
} from 'lucide-react-native';
import {
  formatINR,
  parseIndianNumber,
  sanitizeNumericInput,
} from '../../domain/currency';
import {
  calculateBillTotals,
  createTempId,
} from '../../domain/carryForward';
import { buildUpiPaymentUri, generateBillSummary } from '../../domain/receipt';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import type {
  AdditionalExpenseItem,
  BillPaymentItem,
  PaymentType,
  RentCycle,
  RentCycleStatus,
} from '../../types/domain';
import { useToast } from '../ToastBanner';
import type { ModalRendererProps } from './ModalContext';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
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

function isValidIsoCalendarDate(iso: string): boolean {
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

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function formatIsoToDisplayDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) {
    return iso;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12) {
    return iso;
  }
  return `${pad2(day)} ${SHORT_MONTHS[month - 1]} ${year}`;
}

function sanitizeAmountField(raw: string): string {
  if (raw.trim().startsWith('-')) {
    return `-${sanitizeNumericInput(raw)}`;
  }
  return sanitizeNumericInput(raw);
}

export function MonthlyBillingSheet({
  payload,
  onClose,
}: ModalRendererProps<'monthly_billing'>): React.JSX.Element {
  const {
    snapshot,
    activeMonth,
    activeYear,
    activeRentCycle,
    isLoadingRentCycle,
    isSubmitting,
    error: storeError,
    getLastError,
    loadRentCycle,
    saveBill,
  } = usePortfolioStore();
  const { showToast } = useToast();

  const initialMonth = payload.month ?? activeMonth;
  const initialYear = payload.year ?? activeYear;

  const tenantIdRef = useRef(payload.tenantId);
  tenantIdRef.current = payload.tenantId;
  const periodRef = useRef<{ month: number; year: number }>({
    month: initialMonth,
    year: initialYear,
  });
  const [period, setPeriod] = useState<{ month: number; year: number }>({
    month: initialMonth,
    year: initialYear,
  });

  const viewShotRef = useRef<ViewShotRef>(null);
  const saveLockRef = useRef(false);
  const shareLockRef = useRef(false);
  const isMountedRef = useRef(true);
  const pendingShareCaptureRef = useRef<(() => void) | null>(null);

  const tenantEntry = snapshot?.tenants.find(
    (t) => t.tenant.id === payload.tenantId,
  );
  const tenantName = tenantEntry?.tenant.name ?? 'Tenant';
  const unitLabel =
    payload.unitId ?? tenantEntry?.unitId ?? tenantEntry?.unitLabel ?? '';

  const defaultElecRate = snapshot?.settings.defaultElectricityRate ?? 9;
  const defaultMotorRate = snapshot?.settings.defaultMotorRate ?? 9;
  const defaultMotorPeople = snapshot?.settings.defaultMotorPeople ?? 2;

  const [cycleId, setCycleId] = useState<string | undefined>(undefined);
  const [leaseId, setLeaseId] = useState<string | null>(
    tenantEntry?.lease?.id ?? null,
  );
  const [baseRentText, setBaseRentText] = useState<string>(
    String(tenantEntry?.lease?.monthlyRent ?? tenantEntry?.tenant.monthlyRent ?? 0),
  );
  const [utilitySplitAmount, setUtilitySplitAmount] = useState<number>(0);

  const [electricityEnabled, setElectricityEnabled] = useState(false);
  const [electricityInitialText, setElectricityInitialText] = useState('0');
  const [electricityFinalText, setElectricityFinalText] = useState('0');
  const [electricityMultiplierText, setElectricityMultiplierText] = useState(
    String(defaultElecRate),
  );
  const [electricityReadingDate, setElectricityReadingDate] = useState('');

  const [motorEnabled, setMotorEnabled] = useState(false);
  const [motorInitialText, setMotorInitialText] = useState('0');
  const [motorFinalText, setMotorFinalText] = useState('0');
  const [motorPeopleText, setMotorPeopleText] = useState(
    String(defaultMotorPeople),
  );
  const [motorMultiplierText, setMotorMultiplierText] = useState(
    String(defaultMotorRate),
  );
  const [motorReadingDate, setMotorReadingDate] = useState('');

  const [waterEnabled, setWaterEnabled] = useState(false);
  const [waterAmountText, setWaterAmountText] = useState('0');

  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceAmountText, setMaintenanceAmountText] = useState('0');

  const [additionalExpenses, setAdditionalExpenses] = useState<
    AdditionalExpenseItem[]
  >([]);
  const [payments, setPayments] = useState<BillPaymentItem[]>([]);
  const [baseStatus, setBaseStatus] = useState<RentCycleStatus>('pending');

  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const [savedBanner, setSavedBanner] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedPeriodKey, setLoadedPeriodKey] = useState<string | null>(null);
  const loadRequestSeqRef = useRef(0);
  const initialLeaseIdRef = useRef<string | null>(tenantEntry?.lease?.id ?? null);
  initialLeaseIdRef.current = tenantEntry?.lease?.id ?? null;
  const defaultRatesRef = useRef({
    elecRate: defaultElecRate,
    motorRate: defaultMotorRate,
    motorPeople: defaultMotorPeople,
  });
  defaultRatesRef.current = {
    elecRate: defaultElecRate,
    motorRate: defaultMotorRate,
    motorPeople: defaultMotorPeople,
  };

  const resetCycleFormState = useCallback(() => {
    const rates = defaultRatesRef.current;
    setCycleId(undefined);
    setLeaseId(initialLeaseIdRef.current);
    setBaseRentText('0');
    setUtilitySplitAmount(0);
    setElectricityEnabled(false);
    setElectricityInitialText('0');
    setElectricityFinalText('0');
    setElectricityMultiplierText(String(rates.elecRate));
    setElectricityReadingDate('');
    setMotorEnabled(false);
    setMotorInitialText('0');
    setMotorFinalText('0');
    setMotorPeopleText(String(rates.motorPeople));
    setMotorMultiplierText(String(rates.motorRate));
    setMotorReadingDate('');
    setWaterEnabled(false);
    setWaterAmountText('0');
    setMaintenanceEnabled(false);
    setMaintenanceAmountText('0');
    setAdditionalExpenses([]);
    setPayments([]);
    setBaseStatus('pending');
  }, []);

  const requestLoadCycle = useCallback(
    async (tenantId: string, month: number, year: number): Promise<void> => {
      const seq = ++loadRequestSeqRef.current;
      setLoadedPeriodKey(null);
      setLoadError(null);
      resetCycleFormState();

      const cycle = await loadRentCycle(tenantId, month, year);
      if (!isMountedRef.current || seq !== loadRequestSeqRef.current) {
        return;
      }
      if (!cycle) {
        setLoadError(
          getLastError() ?? 'Failed to load monthly bill. Tap Retry.',
        );
        return;
      }
      if (
        cycle.tenantId !== tenantId ||
        cycle.month !== month ||
        cycle.year !== year
      ) {
        return;
      }
      setLoadError(null);
      setLoadedPeriodKey(`${cycle.tenantId}:${cycle.month}:${cycle.year}`);
    },
    [getLastError, loadRentCycle, resetCycleFormState],
  );

  useEffect(() => {
    if (summaryExpanded && pendingShareCaptureRef.current) {
      const resolve = pendingShareCaptureRef.current;
      pendingShareCaptureRef.current = null;
      resolve();
    }
  }, [summaryExpanded]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pendingShareCaptureRef.current) {
        const resolve = pendingShareCaptureRef.current;
        pendingShareCaptureRef.current = null;
        resolve();
      }
    };
  }, []);

  // Additional expense modal state
  const [expenseModalVisible, setExpenseModalVisible] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expDescText, setExpDescText] = useState('');
  const [expAmountText, setExpAmountText] = useState('');
  const [expDateText, setExpDateText] = useState(getTodayIso());
  const [expModalError, setExpModalError] = useState<string | null>(null);

  // Payment modal state
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [payAmountText, setPayAmountText] = useState('');
  const [payType, setPayType] = useState<PaymentType>('cash');
  const [payDateText, setPayDateText] = useState(getTodayIso());
  const [payNoteText, setPayNoteText] = useState('');
  const [payModalError, setPayModalError] = useState<string | null>(null);

  useEffect(() => {
    const next = {
      month: payload.month ?? activeMonth,
      year: payload.year ?? activeYear,
    };
    periodRef.current = next;
    setPeriod(next);
    setSummaryExpanded(true);
    setExpenseModalVisible(false);
    setEditingExpenseId(null);
    setExpModalError(null);
    setPaymentModalVisible(false);
    setEditingPaymentId(null);
    setPayModalError(null);
    setSavedBanner(false);
    setActionError(null);
    void requestLoadCycle(payload.tenantId, next.month, next.year);
  }, [payload.tenantId, payload.month, payload.year, activeMonth, activeYear, requestLoadCycle]);

  useEffect(() => {
    if (!activeRentCycle) {
      return;
    }
    if (
      activeRentCycle.tenantId !== payload.tenantId ||
      activeRentCycle.month !== periodRef.current.month ||
      activeRentCycle.year !== periodRef.current.year
    ) {
      return;
    }

    setCycleId(activeRentCycle.id);
    setLeaseId(activeRentCycle.leaseId);
    setBaseRentText(String(activeRentCycle.baseRent));
    setUtilitySplitAmount(activeRentCycle.utilitySplitAmount);

    setElectricityEnabled(activeRentCycle.electricityEnabled);
    setElectricityInitialText(String(activeRentCycle.electricityInitialReading));
    setElectricityFinalText(String(activeRentCycle.electricityFinalReading));
    setElectricityMultiplierText(String(activeRentCycle.electricityMultiplier));
    setElectricityReadingDate(activeRentCycle.electricityReadingDate ?? '');

    setMotorEnabled(activeRentCycle.motorEnabled);
    setMotorInitialText(String(activeRentCycle.motorInitialReading));
    setMotorFinalText(String(activeRentCycle.motorFinalReading));
    setMotorPeopleText(String(activeRentCycle.motorNumberOfPeople));
    setMotorMultiplierText(String(activeRentCycle.motorMultiplier));
    setMotorReadingDate(activeRentCycle.motorReadingDate ?? '');

    setWaterEnabled(activeRentCycle.waterEnabled);
    setWaterAmountText(String(activeRentCycle.waterAmount));

    setMaintenanceEnabled(activeRentCycle.maintenanceEnabled);
    setMaintenanceAmountText(String(activeRentCycle.maintenanceAmount));

    setAdditionalExpenses(activeRentCycle.additionalExpenses);
    setPayments(activeRentCycle.payments);
    setBaseStatus(activeRentCycle.status);
  }, [activeRentCycle, payload.tenantId]);

  const stepMonth = (delta: -1 | 1) => {
    const curr = periodRef.current;
    let nextMonth = curr.month + delta;
    let nextYear = curr.year;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    const next = { month: nextMonth, year: nextYear };
    periodRef.current = next;
    setPeriod(next);
    setSavedBanner(false);
    setActionError(null);
    void requestLoadCycle(payload.tenantId, next.month, next.year);
  };

  const elecInitNum = parseIndianNumber(electricityInitialText);
  const elecFinalNum = parseIndianNumber(electricityFinalText);
  const elecMultNum = parseIndianNumber(electricityMultiplierText);

  const motorInitNum = parseIndianNumber(motorInitialText);
  const motorFinalNum = parseIndianNumber(motorFinalText);
  const motorMultNum = parseIndianNumber(motorMultiplierText);
  const motorPeopleRaw = parseIndianNumber(motorPeopleText);

  const waterAmountNum = parseIndianNumber(waterAmountText);
  const maintenanceAmountNum = parseIndianNumber(maintenanceAmountText);
  const baseRentNum = parseIndianNumber(baseRentText);

  const liveTotals = useMemo(
    () =>
      calculateBillTotals({
        baseRent: baseRentNum,
        utilitySplitAmount,
        electricityEnabled,
        electricityInitialReading: elecInitNum,
        electricityFinalReading: elecFinalNum,
        electricityMultiplier: elecMultNum,
        motorEnabled,
        motorInitialReading: motorInitNum,
        motorFinalReading: motorFinalNum,
        motorMultiplier: motorMultNum,
        motorNumberOfPeople: motorPeopleRaw,
        waterEnabled,
        waterAmount: waterAmountNum,
        maintenanceEnabled,
        maintenanceAmount: maintenanceAmountNum,
        additionalExpenses,
        payments,
        isOverdue: baseStatus === 'overdue',
      }),
    [
      baseRentNum,
      utilitySplitAmount,
      electricityEnabled,
      elecInitNum,
      elecFinalNum,
      elecMultNum,
      motorEnabled,
      motorInitNum,
      motorFinalNum,
      motorMultNum,
      motorPeopleRaw,
      waterEnabled,
      waterAmountNum,
      maintenanceEnabled,
      maintenanceAmountNum,
      additionalExpenses,
      payments,
      baseStatus,
    ],
  );

  const liveBill: RentCycle = useMemo(
    () => ({
      id: cycleId,
      leaseId,
      tenantId: payload.tenantId,
      month: period.month,
      year: period.year,
      baseRent: baseRentNum,
      utilitySplitAmount,
      electricityEnabled,
      electricityInitialReading: elecInitNum,
      electricityFinalReading: elecFinalNum,
      electricityMultiplier: elecMultNum,
      electricityReadingDate: electricityEnabled
        ? electricityReadingDate.trim() || null
        : null,
      electricityAmount: liveTotals.electricityAmount,
      motorEnabled,
      motorInitialReading: motorInitNum,
      motorFinalReading: motorFinalNum,
      motorMultiplier: motorMultNum,
      motorNumberOfPeople: liveTotals.motorPeople,
      motorReadingDate: motorEnabled ? motorReadingDate.trim() || null : null,
      motorAmount: liveTotals.motorAmount,
      waterEnabled,
      waterAmount: liveTotals.waterAmount,
      maintenanceEnabled,
      maintenanceAmount: liveTotals.maintenanceAmount,
      totalDue: liveTotals.totalDue,
      amountPaid: liveTotals.totalPayments,
      pendingAmount: liveTotals.pendingAmount,
      status: liveTotals.status,
      additionalExpenses,
      payments,
    }),
    [
      cycleId,
      leaseId,
      payload.tenantId,
      period.month,
      period.year,
      baseRentNum,
      utilitySplitAmount,
      electricityEnabled,
      elecInitNum,
      elecFinalNum,
      elecMultNum,
      electricityReadingDate,
      liveTotals,
      motorEnabled,
      motorInitNum,
      motorFinalNum,
      motorMultNum,
      motorReadingDate,
      waterEnabled,
      maintenanceEnabled,
      additionalExpenses,
      payments,
    ],
  );

  const receiptText = useMemo(
    () => generateBillSummary(liveBill, tenantName, unitLabel),
    [liveBill, tenantName, unitLabel],
  );
  const receiptLines = useMemo(() => receiptText.split('\n'), [receiptText]);

  const elecDeltaWarning =
    electricityEnabled &&
    electricityFinalText.trim().length > 0 &&
    elecFinalNum < elecInitNum;
  const motorDeltaWarning =
    motorEnabled &&
    motorFinalText.trim().length > 0 &&
    motorFinalNum < motorInitNum;
  const motorPeopleWarning =
    motorEnabled && (!motorPeopleText.trim() || motorPeopleRaw < 1);

  const expectedPeriodKey = `${payload.tenantId}:${period.month}:${period.year}`;
  const isCycleMismatch =
    activeRentCycle !== null &&
    (activeRentCycle.tenantId !== payload.tenantId ||
      activeRentCycle.month !== period.month ||
      activeRentCycle.year !== period.year);
  const isCycleReady =
    loadedPeriodKey === expectedPeriodKey &&
    !isLoadingRentCycle &&
    loadError === null &&
    !isCycleMismatch;
  const toolbarActionsDisabled = isSubmitting || !isCycleReady;

  const handleCalculateAndSave = async () => {
    if (saveLockRef.current || toolbarActionsDisabled) {
      return;
    }

    const elecDateTrimmed = electricityReadingDate.trim();
    if (
      electricityEnabled &&
      elecDateTrimmed &&
      !isValidIsoCalendarDate(elecDateTrimmed)
    ) {
      setActionError('Electricity reading date must be YYYY-MM-DD.');
      return;
    }

    const motorDateTrimmed = motorReadingDate.trim();
    if (
      motorEnabled &&
      motorDateTrimmed &&
      !isValidIsoCalendarDate(motorDateTrimmed)
    ) {
      setActionError('Motor reading date must be YYYY-MM-DD.');
      return;
    }

    saveLockRef.current = true;
    setActionError(null);

    try {
      const saved = await saveBill(liveBill);
      if (
        !isMountedRef.current ||
        tenantIdRef.current !== liveBill.tenantId ||
        periodRef.current.month !== liveBill.month ||
        periodRef.current.year !== liveBill.year
      ) {
        return;
      }
      if (saved) {
        setSavedBanner(true);
        showToast('Bill saved successfully');
      } else {
        setActionError(
          getLastError() ?? storeError ?? 'Unable to save monthly bill.',
        );
      }
    } finally {
      saveLockRef.current = false;
    }
  };

  const handleCopySummary = async () => {
    if (toolbarActionsDisabled) {
      return;
    }
    setActionError(null);
    try {
      await Clipboard.setStringAsync(receiptText);
      if (!isMountedRef.current) {
        return;
      }
      showToast('Bill summary copied');
    } catch {
      if (isMountedRef.current) {
        setActionError('Failed to copy bill summary.');
      }
    }
  };

  const handleShareReceipt = async () => {
    if (
      shareLockRef.current ||
      !isMountedRef.current ||
      toolbarActionsDisabled
    ) {
      return;
    }
    shareLockRef.current = true;
    setActionError(null);

    try {
      if (!summaryExpanded) {
        await new Promise<void>((resolve) => {
          let settled = false;
          let timer: ReturnType<typeof setTimeout> | null = null;
          const finish = () => {
            if (settled) {
              return;
            }
            settled = true;
            if (timer) {
              clearTimeout(timer);
              timer = null;
            }
            if (pendingShareCaptureRef.current === finish) {
              pendingShareCaptureRef.current = null;
            }
            resolve();
          };
          pendingShareCaptureRef.current = finish;
          timer = setTimeout(finish, 150);
          setSummaryExpanded(true);
        });
        if (!isMountedRef.current) {
          return;
        }
        await new Promise<void>((resolve) => {
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => resolve());
          } else {
            setTimeout(resolve, 0);
          }
        });
      }

      if (!isMountedRef.current) {
        return;
      }

      try {
        const captureFn = viewShotRef.current?.capture;
        let uri: string | undefined;
        if (typeof captureFn === 'function') {
          uri = await captureFn();
        } else if (viewShotRef.current) {
          uri = await captureRef(viewShotRef, {
            format: 'png',
            quality: 1,
            result: 'tmpfile',
          });
        }

        if (!isMountedRef.current) {
          return;
        }

        const canShare = uri ? await Sharing.isAvailableAsync() : false;
        if (!isMountedRef.current) {
          return;
        }

        if (uri && canShare) {
          await Sharing.shareAsync(uri, {
            mimeType: 'image/png',
            dialogTitle: `${tenantName} Bill Summary`,
          });
        } else {
          await Share.share({
            message: receiptText,
            title: `${tenantName} Bill Summary`,
          });
        }
      } catch {
        if (!isMountedRef.current) {
          return;
        }
        try {
          await Share.share({
            message: receiptText,
            title: `${tenantName} Bill Summary`,
          });
        } catch {
          if (isMountedRef.current) {
            setActionError('Unable to share bill summary.');
          }
        }
      }
    } finally {
      shareLockRef.current = false;
    }
  };

  const handleRequestUpi = async () => {
    if (toolbarActionsDisabled) {
      return;
    }
    setActionError(null);
    if (liveTotals.pendingAmount <= 0) {
      setActionError('No pending balance due for UPI payment.');
      return;
    }

    const vpa = snapshot?.settings.upiVpa ?? '';
    const payeeName =
      snapshot?.settings.upiPayeeName ||
      snapshot?.settings.ownerName ||
      'Landlord';

    try {
      const uri = buildUpiPaymentUri({
        pa: vpa,
        pn: payeeName,
        am: liveTotals.pendingAmount,
        tn: `${SHORT_MONTHS[period.month - 1]} ${period.year} Rent`,
      });
      const canOpen = await Linking.canOpenURL(uri);
      if (!isMountedRef.current) {
        return;
      }
      if (!canOpen) {
        setActionError('No UPI app installed to open payment request.');
        return;
      }
      await Linking.openURL(uri);
    } catch (err) {
      if (isMountedRef.current) {
        setActionError(
          err instanceof Error ? err.message : 'Invalid UPI VPA configuration.',
        );
      }
    }
  };

  // Additional expense sub-modal handlers
  const openAddExpenseModal = () => {
    setEditingExpenseId(null);
    setExpDescText('');
    setExpAmountText('');
    setExpDateText(getTodayIso());
    setExpModalError(null);
    setExpenseModalVisible(true);
  };

  const openEditExpenseModal = (item: AdditionalExpenseItem) => {
    setEditingExpenseId(item.id);
    setExpDescText(item.description);
    setExpAmountText(String(item.amount));
    setExpDateText(item.expenseDate);
    setExpModalError(null);
    setExpenseModalVisible(true);
  };

  const handleSaveAdditionalExpense = () => {
    const desc = expDescText.trim();
    if (!desc) {
      setExpModalError('Description is required.');
      return;
    }
    const amt = parseIndianNumber(expAmountText);
    if (!Number.isFinite(amt) || amt <= 0) {
      setExpModalError('Amount must be greater than ₹0.');
      return;
    }
    const dateVal = expDateText.trim() || getTodayIso();
    if (!isValidIsoCalendarDate(dateVal)) {
      setExpModalError('Enter a valid date (YYYY-MM-DD).');
      return;
    }

    setSavedBanner(false);
    if (editingExpenseId) {
      setAdditionalExpenses((prev) =>
        prev.map((item) =>
          item.id === editingExpenseId
            ? { ...item, description: desc, amount: amt, expenseDate: dateVal }
            : item,
        ),
      );
    } else {
      setAdditionalExpenses((prev) => [
        ...prev,
        {
          id: createTempId('exp'),
          description: desc,
          amount: amt,
          expenseDate: dateVal,
        },
      ]);
    }
    setExpenseModalVisible(false);
  };

  const handleDeleteAdditionalExpense = () => {
    if (!editingExpenseId) {
      return;
    }
    const targetId = editingExpenseId;
    Alert.alert('Delete Expense', 'Delete this expense?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setSavedBanner(false);
          setAdditionalExpenses((prev) =>
            prev.filter((item) => item.id !== targetId),
          );
          setExpenseModalVisible(false);
        },
      },
    ]);
  };

  // Payment sub-modal handlers
  const openAddPaymentModal = () => {
    setEditingPaymentId(null);
    setPayAmountText('');
    setPayType('cash');
    setPayDateText(getTodayIso());
    setPayNoteText('');
    setPayModalError(null);
    setPaymentModalVisible(true);
  };

  const openEditPaymentModal = (item: BillPaymentItem) => {
    setEditingPaymentId(item.id);
    setPayAmountText(String(item.amount));
    setPayType(item.paymentType);
    setPayDateText(item.paymentDate);
    setPayNoteText(item.note ?? '');
    setPayModalError(null);
    setPaymentModalVisible(true);
  };

  const handleSavePayment = () => {
    const amt = parseIndianNumber(payAmountText);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayModalError('Payment amount must be greater than ₹0.');
      return;
    }
    const dateVal = payDateText.trim() || getTodayIso();
    if (!isValidIsoCalendarDate(dateVal)) {
      setPayModalError('Enter a valid date (YYYY-MM-DD).');
      return;
    }
    const cleanNote = payNoteText.trim();

    setSavedBanner(false);
    if (editingPaymentId) {
      setPayments((prev) =>
        prev.map((item) =>
          item.id === editingPaymentId
            ? {
                ...item,
                amount: amt,
                paymentType: payType,
                paymentDate: dateVal,
                note: cleanNote || null,
              }
            : item,
        ),
      );
    } else {
      setPayments((prev) => [
        ...prev,
        {
          id: createTempId('pay'),
          amount: amt,
          paymentType: payType,
          paymentDate: dateVal,
          note: cleanNote || null,
        },
      ]);
    }
    setPaymentModalVisible(false);
  };

  const handleDeletePayment = () => {
    if (!editingPaymentId) {
      return;
    }
    const targetId = editingPaymentId;
    Alert.alert('Delete Payment', 'Delete this payment?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setSavedBanner(false);
          setPayments((prev) => prev.filter((item) => item.id !== targetId));
          setPaymentModalVisible(false);
        },
      },
    ]);
  };

  const periodText = `${SHORT_MONTHS[period.month - 1]} ${period.year}`;

  return (
    <View testID="monthly-billing-sheet" style={styles.container}>
      {/* Zone A: Fixed Tenant Header & Month Paginator */}
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text numberOfLines={1} style={styles.tenantTitle}>
            {tenantName}
          </Text>
          {unitLabel ? (
            <Text style={styles.unitSubtitle}>{unitLabel}</Text>
          ) : null}
        </View>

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

      <View style={styles.paginator}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          hitSlop={8}
          onPress={() => stepMonth(-1)}
          style={styles.paginatorArrow}
        >
          <ChevronLeft size={18} color={THEME.colors.textWhite} />
        </Pressable>

        <Text style={styles.paginatorLabel}>{periodText}</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          hitSlop={8}
          onPress={() => stepMonth(1)}
          style={styles.paginatorArrow}
        >
          <ChevronRight size={18} color={THEME.colors.textWhite} />
        </Pressable>
      </View>

      {/* Zone B: Pinned Bill Summary + Toolbar + Receipt */}
      <View style={styles.summarySection}>
        <Pressable
          testID="bill-summary-toggle"
          accessibilityRole="button"
          accessibilityLabel="Toggle Bill Summary"
          onPress={() => setSummaryExpanded((prev) => !prev)}
          style={styles.summaryToggleHeader}
        >
          <View style={styles.summaryTitleRow}>
            <Text style={styles.sectionTitle}>Bill Summary</Text>
            {savedBanner ? (
              <View style={styles.savedPill}>
                <Text style={styles.savedPillText}>Saved!</Text>
              </View>
            ) : null}
          </View>
          {summaryExpanded ? (
            <ChevronUp size={18} color={THEME.colors.textSilver} />
          ) : (
            <ChevronDown size={18} color={THEME.colors.textSilver} />
          )}
        </Pressable>

        <View style={styles.toolbarRow}>
          <Pressable
            accessibilityRole="button"
            disabled={toolbarActionsDisabled}
            onPress={() => void handleCalculateAndSave()}
            style={[
              styles.savePrimaryBtn,
              toolbarActionsDisabled && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.savePrimaryBtnText}>Calculate &amp; Save</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={toolbarActionsDisabled}
            onPress={() => void handleShareReceipt()}
            style={[
              styles.toolbarSecondaryBtn,
              toolbarActionsDisabled && styles.buttonDisabled,
            ]}
          >
            <Share2 size={14} color={THEME.colors.accentLavender} />
            <Text style={styles.toolbarSecondaryText}>Share</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={toolbarActionsDisabled}
            onPress={() => void handleCopySummary()}
            style={[
              styles.toolbarSecondaryBtn,
              toolbarActionsDisabled && styles.buttonDisabled,
            ]}
          >
            <Copy size={14} color={THEME.colors.accentLavender} />
            <Text style={styles.toolbarSecondaryText}>Copy</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={toolbarActionsDisabled}
          onPress={() => void handleRequestUpi()}
          style={[
            styles.upiButton,
            liveTotals.pendingAmount <= 0 && styles.upiButtonMuted,
            toolbarActionsDisabled && styles.buttonDisabled,
          ]}
        >
          <Text style={styles.upiButtonText}>Request UPI</Text>
        </Pressable>

        {loadError ? (
          <View testID="monthly-billing-load-error" style={styles.loadErrorCard}>
            <Text accessibilityRole="alert" style={styles.errorText}>
              {loadError}
            </Text>
            <Pressable
              testID="monthly-billing-retry-button"
              accessibilityRole="button"
              onPress={() =>
                void requestLoadCycle(
                  payload.tenantId,
                  period.month,
                  period.year,
                )
              }
              style={styles.retryButton}
            >
              <Text style={styles.retryButtonText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {actionError ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {actionError}
          </Text>
        ) : null}

        {summaryExpanded && isCycleReady ? (
          <ViewShot
            ref={viewShotRef}
            options={{ format: 'png', quality: 1, result: 'tmpfile' }}
          >
            <View testID="receipt-card" style={styles.receiptCard}>
              {receiptLines.map((line, index) => {
                const isHeading = index === 0;
                const isPaidLine = line.includes('already given');
                const isPendingLine = line.startsWith('Pending ;-');
                return (
                  <Text
                    key={`${index}-${line}`}
                    style={[
                      styles.receiptLine,
                      isHeading && styles.receiptHeadingLine,
                      isPaidLine && styles.receiptPaidLine,
                      isPendingLine && styles.receiptPendingLine,
                    ]}
                  >
                    {line}
                  </Text>
                );
              })}
            </View>
          </ViewShot>
        ) : !loadError && !isCycleReady ? (
          <Text testID="monthly-billing-loading" style={styles.mutedCopy}>
            Loading monthly bill...
          </Text>
        ) : null}
      </View>

      {/* Zone C: Base Rent, Sub-Meters, Flat Fees, Additional Expenses, Payments */}
      {isCycleReady ? (
        <>
          <View style={styles.card}>
        <Text style={styles.cardTitle}>Rent</Text>
        <TextInput
          value={baseRentText}
          onChangeText={(text) => {
            setSavedBanner(false);
            setBaseRentText(sanitizeNumericInput(text));
          }}
          keyboardType="decimal-pad"
          placeholder="Base Rent"
          placeholderTextColor={THEME.colors.textMuted}
          style={[styles.input, styles.numericInput]}
        />
      </View>

      {/* Electricity Sub-Meter */}
      <View style={styles.card}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: electricityEnabled }}
          onPress={() => {
            setSavedBanner(false);
            setElectricityEnabled((prev) => !prev);
          }}
          style={styles.toggleRow}
        >
          <Text style={styles.cardTitle}>Electricity</Text>
          <View style={styles.toggleRight}>
            <Text style={styles.computedAmount}>
              {formatINR(liveTotals.electricityAmount)}
            </Text>
            <View
              style={[
                styles.toggleBadge,
                electricityEnabled && styles.toggleBadgeActive,
              ]}
            >
              <Text
                style={[
                  styles.toggleBadgeText,
                  electricityEnabled && styles.toggleBadgeTextActive,
                ]}
              >
                {electricityEnabled ? 'ON' : 'OFF'}
              </Text>
            </View>
          </View>
        </Pressable>

        {electricityEnabled || elecInitNum > 0 || elecFinalNum > 0 ? (
          <View style={styles.meterGrid}>
            <View style={styles.rowFields}>
              <TextInput
                value={electricityInitialText}
                onChangeText={(text) => {
                  setSavedBanner(false);
                  setElectricityInitialText(sanitizeNumericInput(text));
                }}
                editable={electricityEnabled}
                keyboardType="decimal-pad"
                placeholder="Electricity Initial"
                placeholderTextColor={THEME.colors.textMuted}
                style={[
                  styles.input,
                  styles.flexField,
                  styles.numericInput,
                  !electricityEnabled && styles.inputReadOnly,
                ]}
              />
              <TextInput
                value={electricityFinalText}
                onChangeText={(text) => {
                  setSavedBanner(false);
                  setElectricityFinalText(sanitizeNumericInput(text));
                }}
                editable={electricityEnabled}
                keyboardType="decimal-pad"
                placeholder="Electricity Final"
                placeholderTextColor={THEME.colors.textMuted}
                style={[
                  styles.input,
                  styles.flexField,
                  styles.numericInput,
                  !electricityEnabled && styles.inputReadOnly,
                ]}
              />
            </View>

            {electricityEnabled ? (
              <>
                <View style={styles.rowFields}>
                  <TextInput
                    value={electricityMultiplierText}
                    onChangeText={(text) => {
                      setSavedBanner(false);
                      setElectricityMultiplierText(sanitizeNumericInput(text));
                    }}
                    keyboardType="decimal-pad"
                    placeholder="Electricity Rate"
                    placeholderTextColor={THEME.colors.textMuted}
                    style={[styles.input, styles.rateField, styles.numericInput]}
                  />
                  <TextInput
                    value={electricityReadingDate}
                    onChangeText={(text) => {
                      setSavedBanner(false);
                      setElectricityReadingDate(text);
                    }}
                    placeholder="Reading Date (YYYY-MM-DD)"
                    placeholderTextColor={THEME.colors.textMuted}
                    style={[styles.input, styles.flexField, styles.numericInput]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setSavedBanner(false);
                      setElectricityReadingDate(getTodayIso());
                    }}
                    style={styles.todayChip}
                  >
                    <Text style={styles.todayChipText}>Today</Text>
                  </Pressable>
                </View>

                {elecDeltaWarning ? (
                  <Text style={styles.warningText}>
                    Final reading is below initial reading (clamped to 0 units).
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Motor Sub-Meter */}
      <View style={styles.card}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: motorEnabled }}
          onPress={() => {
            setSavedBanner(false);
            setMotorEnabled((prev) => !prev);
          }}
          style={styles.toggleRow}
        >
          <Text style={styles.cardTitle}>Motor</Text>
          <View style={styles.toggleRight}>
            <Text style={styles.computedAmount}>
              {formatINR(liveTotals.motorAmount)}
            </Text>
            <View
              style={[
                styles.toggleBadge,
                motorEnabled && styles.toggleBadgeActive,
              ]}
            >
              <Text
                style={[
                  styles.toggleBadgeText,
                  motorEnabled && styles.toggleBadgeTextActive,
                ]}
              >
                {motorEnabled ? 'ON' : 'OFF'}
              </Text>
            </View>
          </View>
        </Pressable>

        {motorEnabled || motorInitNum > 0 || motorFinalNum > 0 ? (
          <View style={styles.meterGrid}>
            <View style={styles.rowFields}>
              <TextInput
                value={motorInitialText}
                onChangeText={(text) => {
                  setSavedBanner(false);
                  setMotorInitialText(sanitizeNumericInput(text));
                }}
                editable={motorEnabled}
                keyboardType="decimal-pad"
                placeholder="Motor Initial"
                placeholderTextColor={THEME.colors.textMuted}
                style={[
                  styles.input,
                  styles.flexField,
                  styles.numericInput,
                  !motorEnabled && styles.inputReadOnly,
                ]}
              />
              <TextInput
                value={motorFinalText}
                onChangeText={(text) => {
                  setSavedBanner(false);
                  setMotorFinalText(sanitizeNumericInput(text));
                }}
                editable={motorEnabled}
                keyboardType="decimal-pad"
                placeholder="Motor Final"
                placeholderTextColor={THEME.colors.textMuted}
                style={[
                  styles.input,
                  styles.flexField,
                  styles.numericInput,
                  !motorEnabled && styles.inputReadOnly,
                ]}
              />
            </View>

            {motorEnabled ? (
              <>
                <View style={styles.rowFields}>
                  <TextInput
                    value={motorPeopleText}
                    onChangeText={(text) => {
                      setSavedBanner(false);
                      setMotorPeopleText(sanitizeNumericInput(text));
                    }}
                    keyboardType="numeric"
                    placeholder="No. of People"
                    placeholderTextColor={THEME.colors.textMuted}
                    style={[styles.input, styles.flexField, styles.numericInput]}
                  />
                  <TextInput
                    value={motorMultiplierText}
                    onChangeText={(text) => {
                      setSavedBanner(false);
                      setMotorMultiplierText(sanitizeNumericInput(text));
                    }}
                    keyboardType="decimal-pad"
                    placeholder="Motor Rate"
                    placeholderTextColor={THEME.colors.textMuted}
                    style={[styles.input, styles.flexField, styles.numericInput]}
                  />
                </View>

                <View style={styles.rowFields}>
                  <TextInput
                    value={motorReadingDate}
                    onChangeText={(text) => {
                      setSavedBanner(false);
                      setMotorReadingDate(text);
                    }}
                    placeholder="Reading Date (YYYY-MM-DD)"
                    placeholderTextColor={THEME.colors.textMuted}
                    style={[styles.input, styles.flexField, styles.numericInput]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setSavedBanner(false);
                      setMotorReadingDate(getTodayIso());
                    }}
                    style={styles.todayChip}
                  >
                    <Text style={styles.todayChipText}>Today</Text>
                  </Pressable>
                </View>

                {motorDeltaWarning ? (
                  <Text style={styles.warningText}>
                    Motor final reading is below initial reading (clamped to 0 units).
                  </Text>
                ) : null}
                {motorPeopleWarning ? (
                  <Text style={styles.warningText}>
                    No. of people clamped to minimum 1.
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Water Flat Fee */}
      <View style={styles.card}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: waterEnabled }}
          onPress={() => {
            setSavedBanner(false);
            setWaterEnabled((prev) => !prev);
          }}
          style={styles.toggleRow}
        >
          <Text style={styles.cardTitle}>Water</Text>
          <View style={styles.toggleRight}>
            <Text style={styles.computedAmount}>
              {formatINR(liveTotals.waterAmount)}
            </Text>
            <View
              style={[
                styles.toggleBadge,
                waterEnabled && styles.toggleBadgeActive,
              ]}
            >
              <Text
                style={[
                  styles.toggleBadgeText,
                  waterEnabled && styles.toggleBadgeTextActive,
                ]}
              >
                {waterEnabled ? 'ON' : 'OFF'}
              </Text>
            </View>
          </View>
        </Pressable>

        {waterEnabled ? (
          <TextInput
            value={waterAmountText}
            onChangeText={(text) => {
              setSavedBanner(false);
              setWaterAmountText(sanitizeNumericInput(text));
            }}
            keyboardType="decimal-pad"
            placeholder="Water Amount"
            placeholderTextColor={THEME.colors.textMuted}
            style={[styles.input, styles.numericInput]}
          />
        ) : null}
      </View>

      {/* Maintenance Flat Fee */}
      <View style={styles.card}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: maintenanceEnabled }}
          onPress={() => {
            setSavedBanner(false);
            setMaintenanceEnabled((prev) => !prev);
          }}
          style={styles.toggleRow}
        >
          <Text style={styles.cardTitle}>Maintenance</Text>
          <View style={styles.toggleRight}>
            <Text style={styles.computedAmount}>
              {formatINR(liveTotals.maintenanceAmount)}
            </Text>
            <View
              style={[
                styles.toggleBadge,
                maintenanceEnabled && styles.toggleBadgeActive,
              ]}
            >
              <Text
                style={[
                  styles.toggleBadgeText,
                  maintenanceEnabled && styles.toggleBadgeTextActive,
                ]}
              >
                {maintenanceEnabled ? 'ON' : 'OFF'}
              </Text>
            </View>
          </View>
        </Pressable>

        {maintenanceEnabled ? (
          <TextInput
            value={maintenanceAmountText}
            onChangeText={(text) => {
              setSavedBanner(false);
              setMaintenanceAmountText(sanitizeNumericInput(text));
            }}
            keyboardType="decimal-pad"
            placeholder="Maintenance Amount"
            placeholderTextColor={THEME.colors.textMuted}
            style={[styles.input, styles.numericInput]}
          />
        ) : null}
      </View>

      {/* Additional Expenses Section */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.cardTitle}>Additional Expenses</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add additional expense"
            onPress={openAddExpenseModal}
            style={styles.iconAddButton}
          >
            <Plus size={14} color={THEME.colors.bgPhone} />
          </Pressable>
        </View>

        {additionalExpenses.length === 0 ? (
          <Text style={styles.mutedCopy}>No additional expenses added.</Text>
        ) : (
          <View style={styles.childList}>
            {additionalExpenses.map((exp) => (
              <Pressable
                key={exp.id}
                accessibilityRole="button"
                onPress={() => openEditExpenseModal(exp)}
                style={styles.childRow}
              >
                <View style={styles.childRowInfo}>
                  <Text style={styles.childRowTitle}>{exp.description}</Text>
                  <Text style={styles.childRowMeta}>
                    {formatIsoToDisplayDate(exp.expenseDate)}
                  </Text>
                </View>
                <Text style={styles.childRowAmount}>
                  {formatINR(exp.amount)}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {/* Payment History Section */}
      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.cardTitle}>Payment History</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add payment"
            onPress={openAddPaymentModal}
            style={styles.iconAddButton}
          >
            <Plus size={14} color={THEME.colors.bgPhone} />
          </Pressable>
        </View>

        {payments.length === 0 ? (
          <Text style={styles.mutedCopy}>No payments recorded yet.</Text>
        ) : (
          <View style={styles.childList}>
            {payments.map((pay) => (
              <Pressable
                key={pay.id}
                accessibilityRole="button"
                onPress={() => openEditPaymentModal(pay)}
                style={styles.childRow}
              >
                <View style={styles.childRowInfo}>
                  <View style={styles.paymentTopLine}>
                    <Text style={styles.childRowAmount}>
                      {formatINR(pay.amount)}
                    </Text>
                    <View style={styles.receivedPill}>
                      <Text style={styles.receivedPillText}>Received</Text>
                    </View>
                  </View>
                  <Text style={styles.childRowMeta}>
                    {formatIsoToDisplayDate(pay.paymentDate)} • {pay.paymentType}
                  </Text>
                  {pay.note ? (
                    <Text style={styles.paymentNote}>{pay.note}</Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </View>
        </>
      ) : null}

      {/* Sub-Modal: Add / Edit Additional Expense */}
      <Modal
        visible={expenseModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setExpenseModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingExpenseId ? 'Edit Expense' : 'New Additional Expense'}
            </Text>

            <TextInput
              value={expDescText}
              onChangeText={(text) => {
                setExpModalError(null);
                setExpDescText(text);
              }}
              placeholder="e.g., aunti ko diye"
              placeholderTextColor={THEME.colors.textMuted}
              style={styles.input}
            />

            <TextInput
              value={expAmountText}
              onChangeText={(text) => {
                setExpModalError(null);
                setExpAmountText(sanitizeAmountField(text));
              }}
              keyboardType="decimal-pad"
              placeholder="Amount"
              placeholderTextColor={THEME.colors.textMuted}
              style={[styles.input, styles.numericInput]}
            />

            <TextInput
              value={expDateText}
              onChangeText={(text) => {
                setExpModalError(null);
                setExpDateText(text);
              }}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={THEME.colors.textMuted}
              style={[styles.input, styles.numericInput]}
            />

            {expModalError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {expModalError}
              </Text>
            ) : null}

            <View style={styles.modalActions}>
              {editingExpenseId ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleDeleteAdditionalExpense}
                  style={styles.deleteBtn}
                >
                  <Text style={styles.deleteBtnText}>Delete</Text>
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => setExpenseModalVisible(false)}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={handleSaveAdditionalExpense}
                style={styles.confirmBtn}
              >
                <Text style={styles.confirmBtnText}>
                  {editingExpenseId ? 'Save' : 'Add Expense'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Sub-Modal: Add / Edit Payment */}
      <Modal
        visible={paymentModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPaymentModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingPaymentId ? 'Edit Payment' : 'Record Partial Payment'}
            </Text>

            <TextInput
              value={payAmountText}
              onChangeText={(text) => {
                setPayModalError(null);
                setPayAmountText(sanitizeAmountField(text));
              }}
              keyboardType="decimal-pad"
              placeholder="Amount"
              placeholderTextColor={THEME.colors.textMuted}
              style={[styles.input, styles.numericInput]}
            />

            <View style={styles.paymentTypeRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: payType === 'cash' }}
                onPress={() => setPayType('cash')}
                style={[
                  styles.typePill,
                  payType === 'cash' && styles.typePillActive,
                ]}
              >
                <Text
                  style={[
                    styles.typePillText,
                    payType === 'cash' && styles.typePillTextActive,
                  ]}
                >
                  Cash
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: payType === 'online' }}
                onPress={() => setPayType('online')}
                style={[
                  styles.typePill,
                  payType === 'online' && styles.typePillActive,
                ]}
              >
                <Text
                  style={[
                    styles.typePillText,
                    payType === 'online' && styles.typePillTextActive,
                  ]}
                >
                  Online
                </Text>
              </Pressable>
            </View>

            <TextInput
              value={payDateText}
              onChangeText={(text) => {
                setPayModalError(null);
                setPayDateText(text);
              }}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={THEME.colors.textMuted}
              style={[styles.input, styles.numericInput]}
            />

            <TextInput
              value={payNoteText}
              onChangeText={(text) => {
                setPayModalError(null);
                setPayNoteText(text);
              }}
              placeholder="e.g., Partial payment"
              placeholderTextColor={THEME.colors.textMuted}
              style={styles.input}
            />

            {payModalError ? (
              <Text accessibilityRole="alert" style={styles.errorText}>
                {payModalError}
              </Text>
            ) : null}

            <View style={styles.modalActions}>
              {editingPaymentId ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleDeletePayment}
                  style={styles.deleteBtn}
                >
                  <Text style={styles.deleteBtnText}>Delete</Text>
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => setPaymentModalVisible(false)}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={handleSavePayment}
                style={styles.confirmBtn}
              >
                <Text style={styles.confirmBtnText}>
                  {editingPaymentId ? 'Save' : 'Add Payment'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  tenantTitle: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 18,
    color: THEME.colors.textWhite,
  },
  unitSubtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    color: THEME.colors.accentLavender,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paginator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: THEME.spacing.xs,
  },
  paginatorArrow: {
    width: 36,
    height: 36,
    borderRadius: THEME.radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.colors.bgSurface2,
  },
  paginatorLabel: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 14,
    color: THEME.colors.textWhite,
  },
  summarySection: {
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm,
  },
  summaryToggleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  sectionTitle: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 14,
    color: THEME.colors.textWhite,
  },
  savedPill: {
    backgroundColor: THEME.colors.limePillBg,
    borderRadius: THEME.radii.full,
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: 2,
  },
  savedPillText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 10,
    color: THEME.colors.accentLime,
  },
  toolbarRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
    alignItems: 'center',
  },
  savePrimaryBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: THEME.spacing.md,
  },
  savePrimaryBtnText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 12,
    color: THEME.colors.bgPhone,
  },
  toolbarSecondaryBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THEME.spacing.xs,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    paddingHorizontal: THEME.spacing.md,
  },
  toolbarSecondaryText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentLavender,
  },
  upiButton: {
    minHeight: 40,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.accentTeal,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiButtonMuted: {
    opacity: 0.65,
  },
  upiButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentMint,
  },
  receiptCard: {
    backgroundColor: THEME.colors.receiptBg,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    gap: 3,
  },
  receiptLine: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.receiptBody,
    ...THEME.fonts.tabular,
  },
  receiptHeadingLine: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 13,
    color: THEME.colors.receiptHeading,
    marginBottom: THEME.spacing.xxs,
  },
  receiptPaidLine: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.receiptPaid,
  },
  receiptPendingLine: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 13,
    color: THEME.colors.receiptPending,
    marginTop: THEME.spacing.xxs,
  },
  card: {
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm,
  },
  cardTitle: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  input: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.sm,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 9,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  numericInput: {
    ...THEME.fonts.tabular,
  },
  inputReadOnly: {
    opacity: 0.65,
    color: THEME.colors.textSecondary,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: THEME.spacing.sm,
  },
  toggleRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  computedAmount: {
    fontFamily: THEME.fonts.displaySemiBold,
    fontSize: 12,
    color: THEME.colors.accentLime,
    ...THEME.fonts.tabular,
  },
  toggleBadge: {
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: 3,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.toggleTrackOff,
  },
  toggleBadgeActive: {
    backgroundColor: THEME.colors.accentLime,
  },
  toggleBadgeText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 10,
    color: THEME.colors.textSilver,
  },
  toggleBadgeTextActive: {
    color: THEME.colors.bgPhone,
  },
  meterGrid: {
    gap: THEME.spacing.sm,
  },
  rowFields: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  flexField: {
    flex: 1,
    minWidth: 0,
  },
  rateField: {
    width: 72,
  },
  todayChip: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 9,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  todayChipText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    color: THEME.colors.accentLavender,
  },
  warningText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.accentPink,
  },
  errorText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.accentPink,
  },
  loadErrorCard: {
    backgroundColor: THEME.colors.pinkPillBg,
    borderWidth: 1,
    borderColor: THEME.colors.accentPink,
    borderRadius: THEME.radii.sm,
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm,
  },
  retryButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.xs,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  retryButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    color: THEME.colors.textWhite,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconAddButton: {
    width: 28,
    height: 28,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutedCopy: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textMuted,
  },
  childList: {
    gap: THEME.spacing.xs,
  },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderSubtle,
    borderRadius: THEME.radii.sm,
    padding: THEME.spacing.sm,
    gap: THEME.spacing.sm,
  },
  childRowInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  childRowTitle: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
  },
  childRowMeta: {
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 10,
    color: THEME.colors.textSecondary,
  },
  childRowAmount: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 12,
    color: THEME.colors.textWhite,
    ...THEME.fonts.tabular,
  },
  paymentTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  receivedPill: {
    backgroundColor: THEME.colors.limePillBg,
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: 2,
    borderRadius: THEME.radii.full,
  },
  receivedPillText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 9,
    color: THEME.colors.accentLime,
  },
  paymentNote: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 11,
    color: THEME.colors.accentLavender,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: THEME.colors.backdrop,
    justifyContent: 'center',
    padding: THEME.spacing.xl,
  },
  modalCard: {
    backgroundColor: THEME.colors.bgSurface,
    borderWidth: 1,
    borderColor: THEME.colors.borderModal,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  modalTitle: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 15,
    color: THEME.colors.textWhite,
  },
  paymentTypeRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
  },
  typePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
  },
  typePillActive: {
    backgroundColor: THEME.colors.accentLavender,
    borderColor: THEME.colors.accentLavender,
  },
  typePillText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.textSilver,
  },
  typePillTextActive: {
    fontFamily: THEME.fonts.bodySemiBold,
    color: THEME.colors.bgPhone,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: THEME.spacing.sm,
  },
  deleteBtn: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 9,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.pinkPillBg,
    marginRight: 'auto',
  },
  deleteBtnText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentPink,
  },
  cancelBtn: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 9,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.bgSurface2,
  },
  cancelBtnText: {
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 12,
    color: THEME.colors.textSilver,
  },
  confirmBtn: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: 9,
    borderRadius: THEME.radii.sm,
    backgroundColor: THEME.colors.accentLime,
  },
  confirmBtnText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 12,
    color: THEME.colors.bgPhone,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
