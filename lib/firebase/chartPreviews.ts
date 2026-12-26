'use client';

import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  CHART_PREVIEW_LIMIT,
  REPORT_KEY_REGEX,
  buildChartPreviewDocId,
  isGatedChartModel,
  type GatedChartModelId,
} from '@/lib/chartAccess';
import { auth, db } from '@/lib/firebase/client';
import { OperationType, handleFirestoreError } from '@/lib/firebase/errors';

const CHART_PREVIEWS_SUBCOLLECTION = 'chart_previews';
const CHART_PREVIEWS_QUERY_LIMIT = 100;

export async function loadChartPreviewCounts(
  userId: string,
): Promise<Record<string, number>> {
  if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) {
    return {};
  }
  const colPath = `users/${userId}/${CHART_PREVIEWS_SUBCOLLECTION}`;
  try {
    const q = query(
      collection(db, 'users', userId, CHART_PREVIEWS_SUBCOLLECTION),
      where('ownerId', '==', userId),
      limit(CHART_PREVIEWS_QUERY_LIMIT),
    );
    const snap = await getDocs(q);
    const counts: Record<string, number> = {};
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const rawUsed = data?.usedCount;
      if (typeof rawUsed === 'number' && Number.isFinite(rawUsed) && rawUsed > 0) {
        counts[docSnap.id] = Math.min(CHART_PREVIEW_LIMIT, Math.floor(rawUsed));
      }
    });
    return counts;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

/**
 * Atomically increments a user's preview counter for a specific gated chart model
 * on a specific report comparison key (capped at CHART_PREVIEW_LIMIT = 2).
 */
export async function consumeChartPreview(
  userId: string,
  modelId: GatedChartModelId,
  reportKey: string,
): Promise<number> {
  if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) {
    throw new Error('Authentication required to consume chart preview.');
  }
  if (!isGatedChartModel(modelId) || !REPORT_KEY_REGEX.test(reportKey)) {
    throw new Error('Invalid chart preview identifier.');
  }

  const docId = buildChartPreviewDocId(modelId, reportKey);
  const docPath = `users/${userId}/${CHART_PREVIEWS_SUBCOLLECTION}/${docId}`;
  const docRef = doc(db, 'users', userId, CHART_PREVIEWS_SUBCOLLECTION, docId);

  try {
    return await runTransaction(db, async (tx) => {
      const existing = await tx.get(docRef);
      if (!existing.exists()) {
        tx.set(docRef, {
          ownerId: userId,
          chartModel: modelId,
          reportKey,
          usedCount: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return 1;
      }

      const data = existing.data();
      const currentUsed =
        typeof data?.usedCount === 'number' && Number.isFinite(data.usedCount)
          ? Math.floor(data.usedCount)
          : 0;

      if (currentUsed >= CHART_PREVIEW_LIMIT) {
        return CHART_PREVIEW_LIMIT;
      }

      const nextUsed = currentUsed + 1;
      tx.update(docRef, {
        usedCount: nextUsed,
        updatedAt: serverTimestamp(),
      });
      return nextUsed;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}
