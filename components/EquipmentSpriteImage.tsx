'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useUserSettings } from '@/hooks/useUserSettings';
import {
  type EquipmentItem,
  type EquipmentSlotId,
  getSlotFallbackIconSrc,
  isEquipmentSpritePending,
  resolveEquipmentSpriteSrc,
} from '@/lib/equipment';

interface EquipmentSpriteImageProps {
  item: EquipmentItem | null | undefined;
  slot: EquipmentSlotId;
  sizes: string;
  alt?: string;
  className?: string;
  spriteStyleOverride?: 'custom' | 'tibia';
}

export function EquipmentSpriteImage({
  item,
  slot,
  sizes,
  alt,
  className = '',
  spriteStyleOverride,
}: EquipmentSpriteImageProps) {
  const { settings } = useUserSettings();
  const effectiveStyle = spriteStyleOverride ?? settings.itemSpriteStyle;
  const primarySrc = resolveEquipmentSpriteSrc(item, slot, effectiveStyle);
  const originalSrc = item?.originalSpriteUrl ?? null;
  const slotFallbackSrc = getSlotFallbackIconSrc(slot);
  const [failedSrcs, setFailedSrcs] = useState<string[]>([]);

  const candidates = [primarySrc, originalSrc, slotFallbackSrc].filter(
    (src, idx, arr): src is string =>
      Boolean(src) && arr.indexOf(src) === idx,
  );
  const activeSrc =
    candidates.find((src) => !failedSrcs.includes(src)) ?? slotFallbackSrc;
  const isExternal = activeSrc.startsWith('http');
  const isFallbackIcon = activeSrc === slotFallbackSrc;
  const pendingSprite = isEquipmentSpritePending(item);

  return (
    <Image
      src={activeSrc}
      alt={alt ?? item?.name ?? ''}
      fill
      sizes={sizes}
      unoptimized={isExternal}
      referrerPolicy="no-referrer"
      onError={() => {
        if (activeSrc !== slotFallbackSrc) {
          setFailedSrcs((prev) =>
            prev.includes(activeSrc) ? prev : [...prev, activeSrc],
          );
        }
      }}
      className={`object-contain ${
        isExternal
          ? '[image-rendering:pixelated] p-1'
          : pendingSprite && isFallbackIcon
            ? 'opacity-85 p-1.5'
            : ''
      } ${className}`.trim()}
    />
  );
}
