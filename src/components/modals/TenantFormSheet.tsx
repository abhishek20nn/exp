import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { X } from 'lucide-react-native';
import { parseIndianNumber, sanitizeNumericInput } from '../../domain/currency';
import { usePortfolioStore } from '../../state/usePortfolioStore';
import { THEME } from '../../theme';
import { useToast } from '../ToastBanner';
import { useModal, type ModalRendererProps } from './ModalContext';

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return false;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= 31 &&
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

interface SelectableUnitOption {
  id: string;
  label: string;
  propertyName: string;
  monthlyRent: number;
}

export function TenantFormSheet({
  payload,
  onClose,
}: ModalRendererProps<'tenant_form'>): React.JSX.Element {
  const {
    snapshot,
    saveTenant,
    isSubmitting,
    error: storeError,
    getLastError,
  } = usePortfolioStore();
  const { showToast } = useToast();
  const { openSheet } = useModal();

  const existingEntry = useMemo(
    () =>
      payload?.tenantId
        ? snapshot?.tenants.find((item) => item.tenant.id === payload.tenantId)
        : undefined,
    [payload?.tenantId, snapshot?.tenants],
  );
  const isEdit = Boolean(existingEntry);

  const availableUnits = useMemo<SelectableUnitOption[]>(() => {
    const list: SelectableUnitOption[] = [];
    for (const property of snapshot?.properties ?? []) {
      for (const unit of property.units) {
        const isCurrentTenantUnit =
          existingEntry?.unitId === unit.id || payload?.unitId === unit.id;
        if (unit.status === 'vacant' || isCurrentTenantUnit) {
          list.push({
            id: unit.id,
            label: unit.label,
            propertyName: property.name,
            monthlyRent: unit.monthlyRent,
          });
        }
      }
    }
    return list;
  }, [existingEntry?.unitId, payload?.unitId, snapshot?.properties]);

  const defaultUnitId = isEdit
    ? existingEntry?.unitId ?? null
    : payload?.unitId ?? availableUnits[0]?.id ?? null;

  const [name, setName] = useState<string>(existingEntry?.tenant.name ?? '');
  const [monthlyRentText, setMonthlyRentText] = useState<string>(
    existingEntry ? String(existingEntry.tenant.monthlyRent) : '',
  );
  const [moveInDate, setMoveInDate] = useState<string>(
    existingEntry?.tenant.moveInDate ?? getTodayIsoDate(),
  );
  const [phone, setPhone] = useState<string>(existingEntry?.tenant.phone ?? '');
  const [email, setEmail] = useState<string>(existingEntry?.tenant.email ?? '');
  const [propertyAddress, setPropertyAddress] = useState<string>(
    existingEntry?.tenant.propertyAddress ?? '',
  );
  const [securityDepositText, setSecurityDepositText] = useState<string>(
    existingEntry?.lease
      ? String(existingEntry.lease.securityDeposit)
      : '',
  );
  const [leaseEndDate, setLeaseEndDate] = useState<string>(
    existingEntry?.lease?.endDate ?? '',
  );
  const [kycVerified, setKycVerified] = useState<boolean>(
    existingEntry?.tenant.kycVerified ?? false,
  );
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(
    defaultUnitId,
  );
  const [formError, setFormError] = useState<string | null>(null);
  const initializedKeyRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  const targetKey = `${payload?.tenantId ?? 'new'}::${payload?.unitId ?? ''}`;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!snapshot) {
      return;
    }
    if (initializedKeyRef.current === targetKey) {
      return;
    }
    if (payload?.tenantId && !existingEntry) {
      return;
    }
    initializedKeyRef.current = targetKey;
    if (existingEntry) {
      setName(existingEntry.tenant.name);
      setMonthlyRentText(String(existingEntry.tenant.monthlyRent));
      setMoveInDate(existingEntry.tenant.moveInDate ?? getTodayIsoDate());
      setPhone(existingEntry.tenant.phone ?? '');
      setEmail(existingEntry.tenant.email ?? '');
      setPropertyAddress(existingEntry.tenant.propertyAddress ?? '');
      setSecurityDepositText(
        existingEntry.lease ? String(existingEntry.lease.securityDeposit) : '',
      );
      setLeaseEndDate(existingEntry.lease?.endDate ?? '');
      setKycVerified(existingEntry.tenant.kycVerified);
      setSelectedUnitId(existingEntry.unitId ?? null);
    } else {
      setName('');
      setMonthlyRentText('');
      setMoveInDate(getTodayIsoDate());
      setPhone('');
      setEmail('');
      setPropertyAddress('');
      setSecurityDepositText('');
      setLeaseEndDate('');
      setKycVerified(false);
      setSelectedUnitId(payload?.unitId ?? availableUnits[0]?.id ?? null);
    }
    setFormError(null);
  }, [availableUnits, existingEntry, payload?.tenantId, payload?.unitId, snapshot, targetKey]);

  const handleSelectUnit = (unitId: string | null) => {
    setSelectedUnitId(unitId);
    if (!isEdit && unitId && !monthlyRentText.trim()) {
      const matched = availableUnits.find((u) => u.id === unitId);
      if (matched && matched.monthlyRent > 0) {
        setMonthlyRentText(String(matched.monthlyRent));
      }
    }
  };

  const handleSubmit = async () => {
    if (isSubmitting) {
      return;
    }

    const trimmedName = name.trim();
    const parsedRent = parseIndianNumber(monthlyRentText);
    if (!trimmedName || !Number.isFinite(parsedRent) || parsedRent <= 0) {
      setFormError('Please fill in all required fields');
      return;
    }

    const trimmedMoveIn = moveInDate.trim() || getTodayIsoDate();
    if (!isValidIsoCalendarDate(trimmedMoveIn)) {
      setFormError('Please enter a valid Move-in Date');
      return;
    }

    const trimmedLeaseEnd = leaseEndDate.trim();
    if (trimmedLeaseEnd && !isValidIsoCalendarDate(trimmedLeaseEnd)) {
      setFormError('Please enter a valid Lease End Date');
      return;
    }
    const effectiveLeaseEnd =
      trimmedLeaseEnd ||
      (isEdit && selectedUnitId === existingEntry?.unitId
        ? existingEntry?.lease?.endDate ?? ''
        : '');
    if (effectiveLeaseEnd && effectiveLeaseEnd < trimmedMoveIn) {
      setFormError('Lease End Date must be on or after Move-in Date');
      return;
    }

    const parsedDeposit = securityDepositText.trim()
      ? parseIndianNumber(securityDepositText)
      : undefined;

    setFormError(null);

    const saved = await saveTenant({
      id: existingEntry?.tenant.id,
      name: trimmedName,
      phone: phone.trim() || null,
      email: email.trim() || null,
      propertyAddress: propertyAddress.trim() || null,
      monthlyRent: parsedRent,
      moveInDate: trimmedMoveIn,
      kycVerified,
      unitId: isEdit ? selectedUnitId : selectedUnitId ?? undefined,
      securityDeposit: parsedDeposit,
      leaseStartDate: trimmedMoveIn,
      leaseEndDate: trimmedLeaseEnd || undefined,
    });

    if (!isMountedRef.current) {
      return;
    }

    if (!saved) {
      setFormError(
        getLastError() ?? storeError ?? 'Unable to save renter details',
      );
      return;
    }

    if (isEdit) {
      showToast('Tenant updated successfully!');
      openSheet('tenant_detail', { tenantId: saved.id });
    } else {
      showToast('Renter added successfully!');
      onClose();
    }
  };

  return (
    <View testID="tenant-form-sheet" style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>
            {isEdit ? 'Edit Renter' : 'Add New Renter'}
          </Text>
          <Text style={styles.subtitle}>
            {isEdit
              ? 'Update tenant profile and lease terms'
              : 'Create a new tenant profile'}
          </Text>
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

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Renter Name *</Text>
        <TextInput
          testID="tenant-form-name"
          style={styles.input}
          value={name}
          onChangeText={(val) => {
            setName(val);
            if (formError) setFormError(null);
          }}
          placeholder="Renter Name"
          placeholderTextColor={THEME.colors.textMuted}
        />
      </View>

      <View style={styles.rowFields}>
        <View style={styles.halfField}>
          <Text style={styles.label}>Monthly Rent *</Text>
          <TextInput
            testID="tenant-form-rent"
            style={styles.input}
            value={monthlyRentText}
            onChangeText={(val) => {
              setMonthlyRentText(sanitizeNumericInput(val));
              if (formError) setFormError(null);
            }}
            placeholder="Monthly Rent (₹)"
            placeholderTextColor={THEME.colors.textMuted}
            keyboardType="numeric"
          />
        </View>

        <View style={styles.halfField}>
          <Text style={styles.label}>Security Deposit</Text>
          <TextInput
            testID="tenant-form-deposit"
            style={styles.input}
            value={securityDepositText}
            onChangeText={(val) =>
              setSecurityDepositText(sanitizeNumericInput(val))
            }
            placeholder="Deposit (₹)"
            placeholderTextColor={THEME.colors.textMuted}
            keyboardType="numeric"
          />
        </View>
      </View>

      <View style={styles.rowFields}>
        <View style={styles.halfField}>
          <Text style={styles.label}>Move-in Date *</Text>
          <TextInput
            testID="tenant-form-movein"
            style={styles.input}
            value={moveInDate}
            onChangeText={(val) => {
              setMoveInDate(val);
              if (formError) setFormError(null);
            }}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={THEME.colors.textMuted}
          />
        </View>

        <View style={styles.halfField}>
          <Text style={styles.label}>Lease End Date</Text>
          <TextInput
            testID="tenant-form-lease-end"
            style={styles.input}
            value={leaseEndDate}
            onChangeText={(val) => {
              setLeaseEndDate(val);
              if (formError) setFormError(null);
            }}
            placeholder="e.g. 2027-11-01"
            placeholderTextColor={THEME.colors.textMuted}
          />
        </View>
      </View>

      <View style={styles.rowFields}>
        <View style={styles.halfField}>
          <Text style={styles.label}>Phone</Text>
          <TextInput
            testID="tenant-form-phone"
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="+91 98..."
            placeholderTextColor={THEME.colors.textMuted}
            keyboardType="phone-pad"
          />
        </View>

        <View style={styles.halfField}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            testID="tenant-form-email"
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="Email (optional)"
            placeholderTextColor={THEME.colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Property Address</Text>
        <TextInput
          testID="tenant-form-address"
          style={styles.input}
          value={propertyAddress}
          onChangeText={setPropertyAddress}
          placeholder="Property Address (optional)"
          placeholderTextColor={THEME.colors.textMuted}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Assign Unit</Text>
        <View style={styles.unitChipsWrap}>
          {availableUnits.map((unit) => {
            const active = selectedUnitId === unit.id;
            return (
              <Pressable
                key={unit.id}
                testID={`tenant-form-unit-${unit.id}`}
                accessibilityRole="button"
                onPress={() => handleSelectUnit(unit.id)}
                style={[styles.unitChip, active && styles.unitChipActive]}
              >
                <Text
                  style={[
                    styles.unitChipText,
                    active && styles.unitChipTextActive,
                  ]}
                >
                  {unit.id} • {unit.label}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            testID="tenant-form-unit-none"
            accessibilityRole="button"
            onPress={() => handleSelectUnit(null)}
            style={[
              styles.unitChip,
              selectedUnitId === null && styles.unitChipActive,
            ]}
          >
            <Text
              style={[
                styles.unitChipText,
                selectedUnitId === null && styles.unitChipTextActive,
              ]}
            >
              Unassigned
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.switchRow}>
        <View style={styles.switchLabelWrap}>
          <Text style={styles.switchTitle}>KYC Verified</Text>
          <Text style={styles.switchSub}>
            Aadhaar &amp; agreement verified
          </Text>
        </View>
        <Switch
          testID="tenant-form-kyc-switch"
          value={kycVerified}
          onValueChange={setKycVerified}
          trackColor={{
            false: THEME.colors.toggleTrackOff,
            true: THEME.colors.accentLime,
          }}
          thumbColor={THEME.colors.textWhite}
        />
      </View>

      {formError ? (
        <Text testID="tenant-form-error" style={styles.errorText}>
          {formError}
        </Text>
      ) : null}

      <View style={styles.actionsRow}>
        <Pressable
          testID="tenant-form-cancel"
          accessibilityRole="button"
          onPress={onClose}
          style={styles.cancelButton}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </Pressable>

        <Pressable
          testID="tenant-form-submit"
          accessibilityRole="button"
          disabled={isSubmitting}
          onPress={() => void handleSubmit()}
          style={[styles.submitButton, isSubmitting && styles.buttonDisabled]}
        >
          <Text style={styles.submitButtonText}>
            {isEdit ? 'Save Changes' : 'Add Renter'}
          </Text>
        </Pressable>
      </View>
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
  title: {
    fontFamily: THEME.fonts.displayBold,
    fontSize: 18,
    color: THEME.colors.textWhite,
  },
  subtitle: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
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
  halfField: {
    flex: 1,
    gap: THEME.spacing.xs,
  },
  label: {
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
    paddingVertical: THEME.spacing.sm,
    fontFamily: THEME.fonts.bodyMedium,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  unitChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: THEME.spacing.xs,
  },
  unitChip: {
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    borderRadius: THEME.radii.full,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
  },
  unitChipActive: {
    backgroundColor: THEME.colors.limePillBg,
    borderColor: THEME.colors.accentLime,
  },
  unitChipText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  unitChipTextActive: {
    color: THEME.colors.accentLime,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.colors.bgPhone,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
  },
  switchLabelWrap: {
    flex: 1,
    paddingRight: THEME.spacing.sm,
  },
  switchTitle: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 13,
    color: THEME.colors.textWhite,
  },
  switchSub: {
    marginTop: THEME.spacing.xxs,
    fontFamily: THEME.fonts.bodyRegular,
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  errorText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 12,
    color: THEME.colors.accentPink,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: THEME.spacing.sm,
    marginTop: THEME.spacing.xs,
  },
  cancelButton: {
    flex: 1,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.bgSurface2,
    borderWidth: 1,
    borderColor: THEME.colors.borderCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontFamily: THEME.fonts.bodySemiBold,
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  submitButton: {
    flex: 1.5,
    minHeight: THEME.layout.minTouchTarget,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitButtonText: {
    fontFamily: THEME.fonts.bodyBold,
    fontSize: 13,
    color: THEME.colors.bgPhone,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
