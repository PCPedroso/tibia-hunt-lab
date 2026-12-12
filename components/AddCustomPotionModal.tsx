'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { PotionCategory, PotionItem } from '@/lib/potions';
import { useI18n } from '@/lib/i18n/context';

interface AddCustomPotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddPotion: (potion: PotionItem) => void;
}

export function AddCustomPotionModal({
  isOpen,
  onClose,
  onAddPotion,
}: AddCustomPotionModalProps) {
  const { dict } = useI18n();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<PotionCategory>('mana');
  const [priceGp, setPriceGp] = useState<number>(100);
  const [minLevel, setMinLevel] = useState<number>(1);
  const [weightOz, setWeightOz] = useState<number>(2.9);
  const [manaMin, setManaMin] = useState<number>(120);
  const [manaMax, setManaMax] = useState<number>(180);
  const [hpMin, setHpMin] = useState<number>(0);
  const [hpMax, setHpMax] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCategoryChange = (next: PotionCategory) => {
    setCategory(next);
    if (next === 'mana') {
      setManaMin(100);
      setManaMax(150);
      setHpMin(0);
      setHpMax(0);
    } else if (next === 'health') {
      setManaMin(0);
      setManaMax(0);
      setHpMin(200);
      setHpMax(300);
    } else {
      setManaMin(100);
      setManaMax(200);
      setHpMin(250);
      setHpMax(350);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(dict.modal.errNameRequired);
      return;
    }
    if (manaMax + hpMax <= 0) {
      setError(dict.modal.errRecoveryZero);
      return;
    }

    const newPotion: PotionItem = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      shortName: trimmed.slice(0, 6).toUpperCase(),
      category,
      minLevel: Math.max(1, minLevel),
      vocations: [dict.supplies.vocationCustom],
      vocationTags: ['mage', 'knight', 'paladin', 'monk'],
      priceGp: Math.max(0, priceGp),
      manaMin: Math.max(0, manaMin),
      manaMax: Math.max(0, manaMax),
      hpMin: Math.max(0, hpMin),
      hpMax: Math.max(0, hpMax),
      weightOz: Math.max(0.1, weightOz),
      isCustom: true,
    };

    onAddPotion(newPotion);
    setName('');
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-potion-modal-title"
    >
      <div className="w-full max-w-lg bg-[var(--thl-card)] border border-[var(--thl-border)] rounded-xl p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between pb-4 border-b border-[var(--thl-border)]">
          <h3
            id="custom-potion-modal-title"
            className="font-display text-lg font-semibold text-[var(--thl-text)]"
          >
            {dict.modal.title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.modal.closeAria}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="custom-potion-name"
              className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
            >
              {dict.modal.itemNameLabel}
            </label>
            <input
              id="custom-potion-name"
              type="text"
              placeholder={dict.modal.itemNamePlaceholder}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] placeholder:text-[var(--thl-text-muted)]/60 focus:outline-none focus:border-[var(--thl-accent)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="custom-potion-category"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.modal.categoryLabel}
              </label>
              <select
                id="custom-potion-category"
                value={category}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as PotionCategory)
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              >
                <option value="mana">{dict.modal.catMana}</option>
                <option value="health">{dict.modal.catHealth}</option>
                <option value="spirit">{dict.modal.catSpirit}</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="custom-potion-price"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.modal.priceLabel}
              </label>
              <input
                id="custom-potion-price"
                type="number"
                min={0}
                value={priceGp}
                onChange={(e) => setPriceGp(Number(e.target.value) || 0)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-accent)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>
            <div>
              <label
                htmlFor="custom-potion-weight"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.modal.weightLabel}
              </label>
              <input
                id="custom-potion-weight"
                type="number"
                min={0.1}
                step={0.1}
                value={weightOz}
                onChange={(e) => setWeightOz(Number(e.target.value) || 1)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="custom-potion-level"
                className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
              >
                {dict.modal.minLevelLabel}
              </label>
              <input
                id="custom-potion-level"
                type="number"
                min={1}
                value={minLevel}
                onChange={(e) => setMinLevel(Number(e.target.value) || 1)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
              />
            </div>
            <div className="flex items-end pb-2 text-xs text-[var(--thl-text-muted)]">
              {dict.modal.fixedAvgHint}
            </div>
          </div>

          {(category === 'mana' || category === 'spirit') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="custom-mana-min"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  {dict.modal.manaMinLabel}
                </label>
                <input
                  id="custom-mana-min"
                  type="number"
                  min={0}
                  value={manaMin}
                  onChange={(e) => setManaMin(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>
              <div>
                <label
                  htmlFor="custom-mana-max"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  {dict.modal.manaMaxLabel}
                </label>
                <input
                  id="custom-mana-max"
                  type="number"
                  min={0}
                  value={manaMax}
                  onChange={(e) => setManaMax(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>
            </div>
          )}

          {(category === 'health' || category === 'spirit') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="custom-hp-min"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  {dict.modal.hpMinLabel}
                </label>
                <input
                  id="custom-hp-min"
                  type="number"
                  min={0}
                  value={hpMin}
                  onChange={(e) => setHpMin(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>
              <div>
                <label
                  htmlFor="custom-hp-max"
                  className="block text-xs font-medium text-[var(--thl-text-muted)] mb-1.5"
                >
                  {dict.modal.hpMaxLabel}
                </label>
                <input
                  id="custom-hp-max"
                  type="number"
                  min={0}
                  value={hpMax}
                  onChange={(e) => setHpMax(Number(e.target.value) || 0)}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[var(--thl-bg)] border border-[var(--thl-border)] font-mono tabular-nums text-sm text-[var(--thl-text)] focus:outline-none focus:border-[var(--thl-accent)]"
                />
              </div>
            </div>
          )}

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--thl-border)]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium text-[var(--thl-text-muted)] hover:text-[var(--thl-text)] hover:bg-[var(--thl-card-high)] transition-colors cursor-pointer"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[var(--thl-accent)] text-[var(--thl-on-accent)] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              {dict.modal.submitBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
