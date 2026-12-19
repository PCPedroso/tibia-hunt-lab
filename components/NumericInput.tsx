'use client';

import { useState } from 'react';

export interface NumericInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step'
  > {
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  fallbackValue?: number;
  integerOnly?: boolean;
}

function clampNumericValue(
  num: number,
  min?: number,
  max?: number,
): number {
  let next = num;
  if (min !== undefined) next = Math.max(min, next);
  if (max !== undefined) next = Math.min(max, next);
  return next;
}

function sanitizeNumericDraft(
  raw: string,
  integerOnly: boolean,
  allowNegative: boolean,
): string {
  let out = '';
  let hasDecimalSep = false;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch >= '0' && ch <= '9') {
      out += ch;
      continue;
    }
    if (allowNegative && ch === '-' && out.length === 0) {
      out += ch;
      continue;
    }
    if (!integerOnly && (ch === '.' || ch === ',') && !hasDecimalSep) {
      hasDecimalSep = true;
      out += ch;
    }
  }

  return out;
}

function parseCompleteNumber(
  raw: string,
  integerOnly: boolean,
): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (
    trimmed === '' ||
    trimmed === '-' ||
    trimmed === '.' ||
    trimmed === '-.' ||
    trimmed.endsWith('.')
  ) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return integerOnly ? Math.round(parsed) : parsed;
}

function isWithinNumericBounds(
  num: number,
  min?: number,
  max?: number,
): boolean {
  if (min !== undefined && num < min) return false;
  if (max !== undefined && num > max) return false;
  return true;
}

export function NumericInput({
  value,
  onValueChange,
  min,
  max,
  step,
  fallbackValue,
  integerOnly = false,
  onFocus,
  onBlur,
  onKeyDown,
  disabled,
  ...rest
}: NumericInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [editState, setEditState] = useState<{
    draft: string;
    syncedValue: number;
  } | null>(null);

  const allowNegative = min === undefined || min < 0;

  const commitRawValue = (raw: string) => {
    const normalized = raw.trim().replace(',', '.');
    const parsed =
      normalized === '' || normalized === '-' || normalized === '.' || normalized === '-.'
        ? null
        : Number(normalized);

    let next: number;
    if (parsed === null || !Number.isFinite(parsed)) {
      const baseFallback = fallbackValue ?? min ?? value;
      next = clampNumericValue(baseFallback, min, max);
    } else {
      const rounded = integerOnly ? Math.round(parsed) : parsed;
      next = clampNumericValue(rounded, min, max);
    }

    if (next !== value) {
      onValueChange(next);
    }
  };

  const displayValue =
    editState !== null && (isFocused || editState.syncedValue === value)
      ? editState.draft
      : String(value);

  return (
    <input
      {...rest}
      type="text"
      inputMode={integerOnly ? 'numeric' : 'decimal'}
      disabled={disabled}
      value={displayValue}
      onFocus={(e) => {
        setIsFocused(true);
        setEditState({ draft: String(value), syncedValue: value });
        onFocus?.(e);
      }}
      onChange={(e) => {
        const sanitized = sanitizeNumericDraft(
          e.target.value,
          integerOnly,
          allowNegative,
        );
        const parsed = parseCompleteNumber(sanitized, integerOnly);
        const inBounds =
          parsed !== null && isWithinNumericBounds(parsed, min, max);

        if (inBounds && parsed !== value) {
          onValueChange(parsed);
        }

        const currentlyFocused =
          isFocused ||
          (typeof document !== 'undefined' &&
            document.activeElement === e.currentTarget);

        if (currentlyFocused || !inBounds) {
          setEditState({
            draft: sanitized,
            syncedValue: inBounds ? parsed : value,
          });
        } else {
          setEditState(null);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const delta = step ?? (integerOnly ? 1 : 0.1);
          const currentParsed = parseCompleteNumber(displayValue, integerOnly);
          const base = currentParsed ?? value;
          const rawNext = e.key === 'ArrowUp' ? base + delta : base - delta;
          const precisionAdjusted = integerOnly
            ? Math.round(rawNext)
            : Number(rawNext.toFixed(4));
          const clamped = clampNumericValue(precisionAdjusted, min, max);
          if (clamped !== value) {
            onValueChange(clamped);
          }
          setEditState({ draft: String(clamped), syncedValue: clamped });
        } else if (e.key === 'Enter') {
          commitRawValue(displayValue);
          e.currentTarget.blur();
        }
        onKeyDown?.(e);
      }}
      onBlur={(e) => {
        if (editState !== null) {
          commitRawValue(editState.draft);
        }
        setIsFocused(false);
        setEditState(null);
        onBlur?.(e);
      }}
    />
  );
}
