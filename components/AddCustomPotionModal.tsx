'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { PotionCategory, PotionItem } from '@/lib/potions';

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
      setError('Informe o nome da poção ou suprimento.');
      return;
    }
    if (manaMax + hpMax <= 0) {
      setError('A recuperação média de mana ou vida precisa ser maior que zero.');
      return;
    }

    const newPotion: PotionItem = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      shortName: trimmed.slice(0, 6).toUpperCase(),
      category,
      minLevel: Math.max(1, minLevel),
      vocations: ['Customizada'],
      vocationTags: ['mage', 'knight', 'paladin'],
      priceGp: Math.max(0, priceGp),
      manaMin: Math.max(0, manaMin),
      manaMax: Math.max(0, manaMax),
      hpMin: Math.max(0, hpMin),
      hpMax: Math.max(0, hpMax),
      weightOz: Math.max(0.1, weightOz),
      notes: 'Item customizado do usuário.',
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
      <div className="w-full max-w-lg bg-[#131620] border border-[#272D3F] rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-[#222736]">
          <h3
            id="custom-potion-modal-title"
            className="font-display text-lg font-semibold text-[#F4F5F8]"
          >
            Adicionar Poção Customizada
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-2 rounded-lg text-[#8B93AA] hover:text-[#ECEEF4] hover:bg-[#1B2030] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="custom-potion-name"
              className="block text-xs font-medium text-[#9AA2B8] mb-1.5"
            >
              Nome do frasco / item
            </label>
            <input
              id="custom-potion-name"
              type="text"
              placeholder="Ex: Custom Super Mana Potion"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] text-sm text-[#ECEEF4] placeholder:text-[#5B6278] focus:outline-none focus:border-[#D4A24C]"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="custom-potion-category"
                className="block text-xs font-medium text-[#9AA2B8] mb-1.5"
              >
                Categoria
              </label>
              <select
                id="custom-potion-category"
                value={category}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as PotionCategory)
                }
                className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              >
                <option value="mana">Mana</option>
                <option value="health">Vida (HP)</option>
                <option value="spirit">Spirit (Híbrida)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="custom-potion-price"
                className="block text-xs font-medium text-[#9AA2B8] mb-1.5"
              >
                Preço (gp)
              </label>
              <input
                id="custom-potion-price"
                type="number"
                min={0}
                value={priceGp}
                onChange={(e) => setPriceGp(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#F4D08A] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
            <div>
              <label
                htmlFor="custom-potion-weight"
                className="block text-xs font-medium text-[#9AA2B8] mb-1.5"
              >
                Peso (oz)
              </label>
              <input
                id="custom-potion-weight"
                type="number"
                min={0.1}
                step={0.1}
                value={weightOz}
                onChange={(e) => setWeightOz(Number(e.target.value) || 1)}
                className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="custom-potion-level"
                className="block text-xs font-medium text-[#9AA2B8] mb-1.5"
              >
                Nível mínimo
              </label>
              <input
                id="custom-potion-level"
                type="number"
                min={1}
                value={minLevel}
                onChange={(e) => setMinLevel(Number(e.target.value) || 1)}
                className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
              />
            </div>
            <div className="flex items-end pb-2 text-xs text-[#6E768E]">
              Para média fixa, informe o mesmo valor em Mín e Máx.
            </div>
          </div>

          {(category === 'mana' || category === 'spirit') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="custom-mana-min"
                  className="block text-xs font-medium text-sky-300/90 mb-1.5"
                >
                  Mana mínima
                </label>
                <input
                  id="custom-mana-min"
                  type="number"
                  min={0}
                  value={manaMin}
                  onChange={(e) => setManaMin(Number(e.target.value) || 0)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                />
              </div>
              <div>
                <label
                  htmlFor="custom-mana-max"
                  className="block text-xs font-medium text-sky-300/90 mb-1.5"
                >
                  Mana máxima
                </label>
                <input
                  id="custom-mana-max"
                  type="number"
                  min={0}
                  value={manaMax}
                  onChange={(e) => setManaMax(Number(e.target.value) || 0)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                />
              </div>
            </div>
          )}

          {(category === 'health' || category === 'spirit') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="custom-hp-min"
                  className="block text-xs font-medium text-rose-300/90 mb-1.5"
                >
                  Vida mínima
                </label>
                <input
                  id="custom-hp-min"
                  type="number"
                  min={0}
                  value={hpMin}
                  onChange={(e) => setHpMin(Number(e.target.value) || 0)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                />
              </div>
              <div>
                <label
                  htmlFor="custom-hp-max"
                  className="block text-xs font-medium text-rose-300/90 mb-1.5"
                >
                  Vida máxima
                </label>
                <input
                  id="custom-hp-max"
                  type="number"
                  min={0}
                  value={hpMax}
                  onChange={(e) => setHpMax(Number(e.target.value) || 0)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0C0E14] border border-[#272D3F] font-mono tabular-nums text-sm text-[#ECEEF4] focus:outline-none focus:border-[#D4A24C]"
                />
              </div>
            </div>
          )}

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#222736]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#9AA2B8] hover:text-[#ECEEF4] hover:bg-[#1B2030] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#D4A24C] hover:bg-[#E0B15E] text-[#0C0E14] text-sm font-semibold transition-colors cursor-pointer"
            >
              Adicionar poção
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
