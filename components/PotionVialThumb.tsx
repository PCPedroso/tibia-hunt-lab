'use client';

import { useState } from 'react';
import Image from 'next/image';
import { FlaskConical } from 'lucide-react';
import { useUserSettings } from '@/hooks/useUserSettings';
import manaVialImg from '@/src/assets/images/potion_mana_vial_1797007287419.jpg';
import healthVialImg from '@/src/assets/images/potion_health_vial_1797007287624.jpg';
import spiritVialImg from '@/src/assets/images/potion_spirit_vial_1797007287914.jpg';
import {
  type PotionCategory,
  resolveOriginalPotionSpriteUrl,
} from '@/lib/potions';

interface PotionVialThumbProps {
  potionId?: string;
  category: PotionCategory;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  spriteStyleOverride?: 'custom' | 'tibia';
}

const IMAGE_BY_CATEGORY = {
  mana: manaVialImg,
  health: healthVialImg,
  spirit: spiritVialImg,
} as const;

const ALT_BY_CATEGORY: Record<PotionCategory, string> = {
  mana: 'Frasco azul de Mana Potion',
  health: 'Frasco vermelho de Health Potion',
  spirit: 'Frasco híbrido de Spirit Potion',
};

const ICON_COLOR_BY_CATEGORY: Record<PotionCategory, string> = {
  mana: 'text-sky-400',
  health: 'text-rose-400',
  spirit: 'text-amber-400',
};

export function PotionVialThumb({
  potionId,
  category,
  name,
  size = 'md',
  spriteStyleOverride,
}: PotionVialThumbProps) {
  const { settings } = useUserSettings();
  const [hasCustomError, setHasCustomError] = useState(false);
  const [failedExternalUrl, setFailedExternalUrl] = useState<string | null>(null);

  const effectiveStyle = spriteStyleOverride ?? settings.itemSpriteStyle;
  const originalUrl =
    effectiveStyle === 'tibia' ? resolveOriginalPotionSpriteUrl(potionId) : null;
  const showOriginalTibia = Boolean(
    originalUrl && failedExternalUrl !== originalUrl,
  );

  const dimensionClass =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
        ? 'w-14 h-14'
        : 'w-11 h-11';

  return (
    <div
      className={`relative ${dimensionClass} rounded-lg border border-[#262B3D] bg-[#0E1118] overflow-hidden shrink-0 flex items-center justify-center`}
    >
      {showOriginalTibia && originalUrl ? (
        <Image
          src={originalUrl}
          alt={`${name} — Sprite original Tibia`}
          fill
          sizes="56px"
          unoptimized
          referrerPolicy="no-referrer"
          className="object-contain [image-rendering:pixelated] p-1"
          onError={() => setFailedExternalUrl(originalUrl)}
        />
      ) : !hasCustomError ? (
        <Image
          src={IMAGE_BY_CATEGORY[category]}
          alt={`${name} — ${ALT_BY_CATEGORY[category]}`}
          fill
          sizes="56px"
          referrerPolicy="no-referrer"
          className="object-cover"
          onError={() => setHasCustomError(true)}
        />
      ) : (
        <FlaskConical
          className={`w-5 h-5 ${ICON_COLOR_BY_CATEGORY[category]}`}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
