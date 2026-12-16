'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SupplyItemComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  ariaLabel?: string;
  maxLength?: number;
  className?: string;
  inputClassName?: string;
  toggleLabel?: string;
}

/**
 * Seletor pesquisável compacto para nomes de itens de supply.
 * Substitui `<datalist>` nativo para manter o menu ancorado ao campo e dentro do modal.
 */
export function SupplyItemCombobox({
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
  maxLength = 60,
  className = '',
  inputClassName = '',
  toggleLabel = 'Mostrar lista de itens',
}: SupplyItemComboboxProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const normalizedValue = value.trim().toLowerCase();

  const filteredOptions = useMemo(() => {
    if (options.length === 0) return [];
    if (showAll || normalizedValue === '') return options;
    const prefix: string[] = [];
    const substring: string[] = [];
    for (const opt of options) {
      const lower = opt.toLowerCase();
      if (lower.startsWith(normalizedValue)) prefix.push(opt);
      else if (lower.includes(normalizedValue)) substring.push(opt);
    }
    return [...prefix, ...substring];
  }, [options, showAll, normalizedValue]);

  const computePlacement = useCallback(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    let limitBottom = window.innerHeight;
    let limitTop = 0;

    // Se estiver dentro de um modal/container com overflow-y-auto, respeita a área visível dele.
    let parent = el.parentElement;
    while (parent) {
      const style = window.getComputedStyle(parent);
      if (/(auto|scroll)/.test(style.overflowY)) {
        const pRect = parent.getBoundingClientRect();
        limitBottom = Math.min(limitBottom, pRect.bottom);
        limitTop = Math.max(limitTop, pRect.top);
        break;
      }
      parent = parent.parentElement;
    }

    const spaceBelow = limitBottom - rect.bottom;
    const spaceAbove = rect.top - limitTop;
    setOpenUpward(spaceBelow < 220 && spaceAbove > spaceBelow);
  }, []);

  const openMenu = useCallback(
    (forceShowAll: boolean) => {
      if (options.length === 0) return;
      computePlacement();
      setShowAll(forceShowAll);
      setIsOpen(true);
    },
    [computePlacement, options.length],
  );

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [isOpen]);

  const selectOption = useCallback(
    (option: string) => {
      onChange(option);
      setIsOpen(false);
      setShowAll(false);
      setHighlightedIndex(-1);
    },
    [onChange],
  );

  const visible = isOpen && filteredOptions.length > 0;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (options.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openMenu(normalizedValue === '' || options.some((o) => o.toLowerCase() === normalizedValue));
        setHighlightedIndex(0);
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openMenu(normalizedValue === '' || options.some((o) => o.toLowerCase() === normalizedValue));
        setHighlightedIndex(Math.max(0, filteredOptions.length - 1));
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? filteredOptions.length - 1 : prev - 1));
      }
      return;
    }
    if (e.key === 'Enter' && visible && highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
      e.preventDefault();
      selectOption(filteredOptions[highlightedIndex] as string);
      return;
    }
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      setHighlightedIndex(-1);
      return;
    }
    if (e.key === 'Tab' && isOpen) {
      setIsOpen(false);
      setHighlightedIndex(-1);
    }
  };

  useEffect(() => {
    if (!visible || highlightedIndex < 0) return;
    const itemEl = listRef.current?.children[highlightedIndex] as HTMLElement | undefined;
    if (itemEl && typeof itemEl.scrollIntoView === 'function') {
      itemEl.scrollIntoView({ block: 'nearest' });
    }
  }, [visible, highlightedIndex]);

  const activeOptionId =
    visible && highlightedIndex >= 0 && highlightedIndex < filteredOptions.length
      ? `${listboxId}-opt-${highlightedIndex}`
      : undefined;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={visible ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onFocus={() => {
          const exactMatch = options.some((o) => o.toLowerCase() === normalizedValue);
          openMenu(normalizedValue === '' || exactMatch);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          if (options.length > 0) {
            computePlacement();
            setShowAll(false);
            setIsOpen(true);
            setHighlightedIndex(-1);
          }
        }}
        onKeyDown={handleKeyDown}
        className={`w-full min-h-[34px] pl-2.5 ${options.length > 0 ? 'pr-8' : 'pr-2.5'} rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-xs text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)] focus:outline-none focus:border-[var(--thl-accent)] ${inputClassName}`}
      />
      {options.length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={toggleLabel}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              setHighlightedIndex(-1);
            } else {
              openMenu(true);
              inputRef.current?.focus();
            }
          }}
          className="absolute right-1 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] cursor-pointer"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-150 ${visible ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      )}
      {visible && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          className={`absolute left-0 right-0 z-30 max-h-52 overflow-y-auto rounded-lg border border-[var(--thl-border)] bg-[var(--thl-card-high)] shadow-2xl py-1 ${
            openUpward ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          {filteredOptions.map((option, idx) => {
            const isSelected = option.toLowerCase() === normalizedValue;
            const isHighlighted = idx === highlightedIndex;
            return (
              <li
                key={option}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onClick={() => selectOption(option)}
                className={`px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isHighlighted
                    ? 'bg-[var(--thl-accent)]/20 text-[var(--thl-text)]'
                    : isSelected
                      ? 'bg-[var(--thl-bg)]/70 text-[var(--thl-text)] font-medium'
                      : 'text-[var(--thl-text-muted)] hover:bg-[var(--thl-bg)] hover:text-[var(--thl-text)]'
                }`}
              >
                <span className="truncate">{option}</span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-[var(--thl-accent)] shrink-0" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
