import type {
  JsonPreserveKeysRule,
  UnifiedDiffHunk,
  UnifiedDiffLine,
  UnifiedDiffResult,
} from '../types';

export const DEFAULT_MAX_MERGE_BYTES = 512 * 1024; // 512 KiB
export const DEFAULT_MAX_DIFF_LINES = 8000;
export const DEFAULT_MAX_UNIFIED_OUTPUT_LINES = 2500;

/**
 * Heuristic check to avoid attempting text diff/merge on binary files (images, fonts, archives).
 */
export function isProbablyBinaryBuffer(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 8192);
  if (sampleLen === 0) return false;
  let suspicious = 0;
  for (let i = 0; i < sampleLen; i += 1) {
    const byte = buf[i];
    if (byte === 0) return true;
    // Control bytes excluding tab (9), LF (10), VT (11), FF (12), CR (13), ESC (27)
    if (byte < 9 || (byte > 13 && byte < 27) || (byte > 27 && byte < 32)) {
      suspicious += 1;
    }
  }
  return suspicious / sampleLen > 0.1;
}

export function isEolOnlyDiffBuffers(localBuf: Buffer, remoteBuf: Buffer): boolean {
  if (localBuf.equals(remoteBuf)) return false;
  if (isProbablyBinaryBuffer(localBuf) || isProbablyBinaryBuffer(remoteBuf)) {
    return false;
  }
  const localNorm = localBuf.toString('utf8').replace(/\r\n/g, '\n');
  const remoteNorm = remoteBuf.toString('utf8').replace(/\r\n/g, '\n');
  return localNorm === remoteNorm;
}

/**
 * Returns true when two text versions differ strictly by line indentation
 * or leading/trailing horizontal whitespace (and/or CRLF vs LF).
 */
export function isIndentOnlyDiff(localText: string, remoteText: string): boolean {
  if (localText === remoteText) return false;
  const localLines = splitLines(localText).lines;
  const remoteLines = splitLines(remoteText).lines;
  if (localLines.length !== remoteLines.length) return false;
  for (let i = 0; i < localLines.length; i += 1) {
    if (localLines[i].trim() !== remoteLines[i].trim()) return false;
  }
  return true;
}

function detectEol(text: string): '\r\n' | '\n' {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const totalLf = (text.match(/\n/g) ?? []).length;
  const lf = totalLf - crlf;
  return crlf > lf ? '\r\n' : '\n';
}

function splitLines(text: string): { lines: string[]; trailingNewline: boolean } {
  const normalized = text.replace(/\r\n/g, '\n');
  if (normalized.length === 0) {
    return { lines: [], trailingNewline: false };
  }
  const trailingNewline = normalized.endsWith('\n');
  const body = trailingNewline ? normalized.slice(0, -1) : normalized;
  return { lines: body.split('\n'), trailingNewline };
}

function joinLines(
  lines: string[],
  trailingNewline: boolean,
  eol: '\r\n' | '\n',
): string {
  if (lines.length === 0) return '';
  return lines.join(eol) + (trailingNewline ? eol : '');
}

interface RawEdit {
  type: 'equal' | 'delete' | 'insert';
  line: string;
}

/**
 * Myers O((N+M)D) line diff with common prefix/suffix trimming and safety edit limit.
 * Returns null if the edit distance exceeds maxEdits (caller treats as too complex/large).
 */
function computeLineEdits(
  a: string[],
  b: string[],
  maxEdits = 4000,
): RawEdit[] | null {
  let start = 0;
  const minLen = Math.min(a.length, b.length);
  while (start < minLen && a[start] === b[start]) {
    start += 1;
  }

  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }

  const prefix: RawEdit[] = a.slice(0, start).map((line) => ({ type: 'equal', line }));
  const suffix: RawEdit[] = a.slice(endA).map((line) => ({ type: 'equal', line }));

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const n = midA.length;
  const m = midB.length;

  if (n === 0 && m === 0) {
    return prefix.concat(suffix);
  }
  if (n === 0) {
    return prefix.concat(
      midB.map((line) => ({ type: 'insert' as const, line })),
      suffix,
    );
  }
  if (m === 0) {
    return prefix.concat(
      midA.map((line) => ({ type: 'delete' as const, line })),
      suffix,
    );
  }

  const maxD = Math.min(n + m, maxEdits);
  const offset = maxD;
  const size = 2 * maxD + 1;
  const v = new Int32Array(size);
  v.fill(-1);
  v[offset + 1] = 0;
  const trace: Array<Map<number, number>> = [];

  let foundD = -1;
  for (let d = 0; d <= maxD; d += 1) {
    const snapshot = new Map<number, number>();
    if (d === 0) {
      snapshot.set(1, v[offset + 1]);
    } else {
      for (let k = -(d - 1); k <= d - 1; k += 2) {
        snapshot.set(k, v[offset + k]);
      }
    }
    trace.push(snapshot);

    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
        x = v[offset + k + 1];
      } else {
        x = v[offset + k - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && midA[x] === midB[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        foundD = d;
        break;
      }
    }
    if (foundD >= 0) break;
  }

  if (foundD < 0) {
    return null;
  }

  const midEdits: RawEdit[] = [];
  let x = n;
  let y = m;
  for (let d = foundD; d > 0; d -= 1) {
    const prev = trace[d];
    const k = x - y;
    const prevDown = prev.get(k + 1) ?? -1;
    const prevRight = prev.get(k - 1) ?? -1;
    let prevK: number;
    if (k === -d || (k !== d && prevRight < prevDown)) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = prev.get(prevK) ?? 0;
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      x -= 1;
      y -= 1;
      midEdits.push({ type: 'equal', line: midA[x] });
    }
    if (x === prevX) {
      y -= 1;
      midEdits.push({ type: 'insert', line: midB[y] });
    } else {
      x -= 1;
      midEdits.push({ type: 'delete', line: midA[x] });
    }
  }
  while (x > 0 && y > 0) {
    x -= 1;
    y -= 1;
    midEdits.push({ type: 'equal', line: midA[x] });
  }
  midEdits.reverse();

  return prefix.concat(midEdits, suffix);
}

interface DiffChangeRegion {
  baseStart: number;
  baseEnd: number;
  replacement: string[];
}

function extractChangeRegions(base: string[], target: string[]): DiffChangeRegion[] | null {
  const edits = computeLineEdits(base, target);
  if (!edits) return null;

  const regions: DiffChangeRegion[] = [];
  let baseIdx = 0;
  let i = 0;

  while (i < edits.length) {
    if (edits[i].type === 'equal') {
      baseIdx += 1;
      i += 1;
      continue;
    }
    const startBase = baseIdx;
    const replacement: string[] = [];
    while (i < edits.length && edits[i].type !== 'equal') {
      if (edits[i].type === 'delete') {
        baseIdx += 1;
      } else {
        replacement.push(edits[i].line);
      }
      i += 1;
    }
    regions.push({ baseStart: startBase, baseEnd: baseIdx, replacement });
  }

  return regions;
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Returns true when `supersetSlice` strictly incorporates every line of `subsetSlice`
 * in order (insertions only) without reintroducing any base line index deleted by `subsetSlice`.
 * Used to avoid false conflicts when a stale base anchor overlaps edits already present locally.
 */
function strictlyIncorporatesLines(
  baseSlice: string[],
  subsetSlice: string[],
  supersetSlice: string[],
): boolean {
  const subsetToSuperset = computeLineEdits(subsetSlice, supersetSlice);
  if (!subsetToSuperset) return false;
  if (subsetToSuperset.some((edit) => edit.type === 'delete')) return false;

  if (baseSlice.length > 0) {
    const baseToSubset = computeLineEdits(baseSlice, subsetSlice);
    const baseToSuperset = computeLineEdits(baseSlice, supersetSlice);
    if (!baseToSubset || !baseToSuperset) return false;

    const deletedBySubset = new Set<number>();
    let idx = 0;
    for (const edit of baseToSubset) {
      if (edit.type === 'equal') {
        idx += 1;
      } else if (edit.type === 'delete') {
        if (baseSlice[idx].trim() !== '') {
          deletedBySubset.add(idx);
        }
        idx += 1;
      }
    }

    if (deletedBySubset.size > 0) {
      idx = 0;
      for (const edit of baseToSuperset) {
        if (edit.type === 'equal') {
          if (deletedBySubset.has(idx)) return false;
          idx += 1;
        } else if (edit.type === 'delete') {
          idx += 1;
        }
      }
    }
  }

  return true;
}

function strictlyIncorporatesSlice(
  baseSlice: string[],
  subsetSlice: string[],
  supersetSlice: string[],
  ignoreIndentation = true,
): boolean {
  if (strictlyIncorporatesLines(baseSlice, subsetSlice, supersetSlice)) {
    return true;
  }
  if (!ignoreIndentation) return false;
  return strictlyIncorporatesLines(
    baseSlice.map((line) => line.trim()),
    subsetSlice.map((line) => line.trim()),
    supersetSlice.map((line) => line.trim()),
  );
}

export interface ThreeWayMergeResult {
  ok: boolean;
  tooComplex?: boolean;
  mergedText: string;
  localHunks: number;
  remoteHunks: number;
  conflictCount: number;
}

/**
 * Deterministic 3-way line merge (diff3-style).
 * Automatically merges non-overlapping regions and identical concurrent edits.
 * Any overlapping differing region increments conflictCount and produces standard markers in mergedText.
 */
export function mergeThreeWayText(
  baseText: string,
  localText: string,
  remoteText: string,
  labels: { local?: string; remote?: string } = {},
  options: { ignoreIndentation?: boolean } = {},
): ThreeWayMergeResult {
  const ignoreIndentation = options.ignoreIndentation ?? true;
  const eol = detectEol(localText || remoteText || baseText);
  const base = splitLines(baseText);
  const local = splitLines(localText);
  const remote = splitLines(remoteText);

  if (
    base.lines.length > DEFAULT_MAX_DIFF_LINES ||
    local.lines.length > DEFAULT_MAX_DIFF_LINES ||
    remote.lines.length > DEFAULT_MAX_DIFF_LINES
  ) {
    return {
      ok: false,
      tooComplex: true,
      mergedText: localText,
      localHunks: 0,
      remoteHunks: 0,
      conflictCount: 1,
    };
  }

  if (localText === remoteText) {
    return {
      ok: true,
      mergedText: localText,
      localHunks: 0,
      remoteHunks: 0,
      conflictCount: 0,
    };
  }

  const localRegions = extractChangeRegions(base.lines, local.lines);
  const remoteRegions = extractChangeRegions(base.lines, remote.lines);
  if (!localRegions || !remoteRegions) {
    return {
      ok: false,
      tooComplex: true,
      mergedText: localText,
      localHunks: 0,
      remoteHunks: 0,
      conflictCount: 1,
    };
  }

  const out: string[] = [];
  let cursor = 0;
  let li = 0;
  let ri = 0;
  let localHunks = 0;
  let remoteHunks = 0;
  let conflictCount = 0;

  const localLabel = labels.local ?? 'LOCAL';
  const remoteLabel = labels.remote ?? 'REMOTE';

  while (li < localRegions.length || ri < remoteRegions.length) {
    const l = li < localRegions.length ? localRegions[li] : null;
    const r = ri < remoteRegions.length ? remoteRegions[ri] : null;

    if (l && (!r || l.baseEnd < r.baseStart)) {
      for (let i = cursor; i < l.baseStart; i += 1) out.push(base.lines[i]);
      out.push(...l.replacement);
      cursor = l.baseEnd;
      li += 1;
      localHunks += 1;
      continue;
    }

    if (r && (!l || r.baseEnd < l.baseStart)) {
      for (let i = cursor; i < r.baseStart; i += 1) out.push(base.lines[i]);
      out.push(...r.replacement);
      cursor = r.baseEnd;
      ri += 1;
      remoteHunks += 1;
      continue;
    }

    // Overlapping or co-located insertion cluster: expand cluster greedily
    const clusterStart = Math.min(l ? l.baseStart : Infinity, r ? r.baseStart : Infinity);
    let clusterEnd = Math.max(
      l && l.baseStart <= clusterStart ? l.baseEnd : clusterStart,
      r && r.baseStart <= clusterStart ? r.baseEnd : clusterStart,
    );

    const clusterL: DiffChangeRegion[] = [];
    const clusterR: DiffChangeRegion[] = [];
    let grew = true;
    while (grew) {
      grew = false;
      while (li < localRegions.length && localRegions[li].baseStart <= clusterEnd) {
        const reg = localRegions[li];
        clusterL.push(reg);
        if (reg.baseEnd > clusterEnd) clusterEnd = reg.baseEnd;
        li += 1;
        grew = true;
      }
      while (ri < remoteRegions.length && remoteRegions[ri].baseStart <= clusterEnd) {
        const reg = remoteRegions[ri];
        clusterR.push(reg);
        if (reg.baseEnd > clusterEnd) clusterEnd = reg.baseEnd;
        ri += 1;
        grew = true;
      }
    }

    for (let i = cursor; i < clusterStart; i += 1) out.push(base.lines[i]);

    const applyCluster = (regs: DiffChangeRegion[]): string[] => {
      const rendered: string[] = [];
      let pos = clusterStart;
      for (const reg of regs) {
        for (let i = pos; i < reg.baseStart; i += 1) rendered.push(base.lines[i]);
        rendered.push(...reg.replacement);
        pos = reg.baseEnd;
      }
      for (let i = pos; i < clusterEnd; i += 1) rendered.push(base.lines[i]);
      return rendered;
    };

    const localSlice = applyCluster(clusterL);
    const remoteSlice = applyCluster(clusterR);
    const baseSlice = base.lines.slice(clusterStart, clusterEnd);

    if (arraysEqual(localSlice, remoteSlice)) {
      out.push(...localSlice);
      localHunks += clusterL.length;
    } else if (
      ignoreIndentation &&
      arraysEqual(
        localSlice.map((line) => line.trim()),
        remoteSlice.map((line) => line.trim()),
      )
    ) {
      out.push(...localSlice);
      localHunks += clusterL.length;
    } else if (
      strictlyIncorporatesSlice(baseSlice, remoteSlice, localSlice, ignoreIndentation)
    ) {
      out.push(...localSlice);
      localHunks += clusterL.length;
    } else if (
      strictlyIncorporatesSlice(baseSlice, localSlice, remoteSlice, ignoreIndentation)
    ) {
      out.push(...remoteSlice);
      remoteHunks += clusterR.length;
    } else {
      conflictCount += 1;
      out.push(`<<<<<<< ${localLabel}`);
      out.push(...localSlice);
      out.push('=======');
      out.push(...remoteSlice);
      out.push(`>>>>>>> ${remoteLabel}`);
    }

    cursor = clusterEnd;
  }

  for (let i = cursor; i < base.lines.length; i += 1) {
    out.push(base.lines[i]);
  }

  const trailingNewline = local.trailingNewline || remote.trailingNewline;
  return {
    ok: conflictCount === 0,
    mergedText: joinLines(out, trailingNewline, eol),
    localHunks,
    remoteHunks,
    conflictCount,
  };
}

/**
 * Generates unified diff hunks with dual line numbers and configurable context.
 */
export function buildUnifiedDiff(
  oldText: string,
  newText: string,
  contextLines = 3,
): UnifiedDiffResult {
  const oldSplit = splitLines(oldText);
  const newSplit = splitLines(newText);

  if (
    oldSplit.lines.length > DEFAULT_MAX_DIFF_LINES ||
    newSplit.lines.length > DEFAULT_MAX_DIFF_LINES
  ) {
    return {
      hunks: [],
      additions: 0,
      deletions: 0,
      truncated: true,
    };
  }

  const edits = computeLineEdits(oldSplit.lines, newSplit.lines);
  if (!edits) {
    // Fallback to whole-file replacement preview (capped)
    const cap = Math.floor(DEFAULT_MAX_UNIFIED_OUTPUT_LINES / 2);
    const lines: UnifiedDiffLine[] = [];
    for (let i = 0; i < Math.min(oldSplit.lines.length, cap); i += 1) {
      lines.push({ type: 'remove', oldLine: i + 1, newLine: null, content: oldSplit.lines[i] });
    }
    for (let i = 0; i < Math.min(newSplit.lines.length, cap); i += 1) {
      lines.push({ type: 'add', oldLine: null, newLine: i + 1, content: newSplit.lines[i] });
    }
    return {
      hunks:
        lines.length > 0
          ? [
              {
                oldStart: 1,
                oldCount: oldSplit.lines.length,
                newStart: 1,
                newCount: newSplit.lines.length,
                lines,
              },
            ]
          : [],
      additions: newSplit.lines.length,
      deletions: oldSplit.lines.length,
      truncated: true,
    };
  }

  const numbered: UnifiedDiffLine[] = [];
  let oldLine = 1;
  let newLine = 1;
  let additions = 0;
  let deletions = 0;

  for (const edit of edits) {
    if (edit.type === 'equal') {
      numbered.push({ type: 'context', oldLine, newLine, content: edit.line });
      oldLine += 1;
      newLine += 1;
    } else if (edit.type === 'delete') {
      numbered.push({ type: 'remove', oldLine, newLine: null, content: edit.line });
      oldLine += 1;
      deletions += 1;
    } else {
      numbered.push({ type: 'add', oldLine: null, newLine, content: edit.line });
      newLine += 1;
      additions += 1;
    }
  }

  if (additions === 0 && deletions === 0) {
    return { hunks: [], additions: 0, deletions: 0, truncated: false };
  }

  // Group into hunks with contextLines surrounding each non-context line
  const changeIndices: number[] = [];
  for (let i = 0; i < numbered.length; i += 1) {
    if (numbered[i].type !== 'context') changeIndices.push(i);
  }

  const ranges: Array<{ start: number; end: number }> = [];
  for (const idx of changeIndices) {
    const s = Math.max(0, idx - contextLines);
    const e = Math.min(numbered.length - 1, idx + contextLines);
    if (ranges.length === 0 || s > ranges[ranges.length - 1].end + 1) {
      ranges.push({ start: s, end: e });
    } else {
      ranges[ranges.length - 1].end = e;
    }
  }

  const hunks: UnifiedDiffHunk[] = [];
  let emitted = 0;
  let truncated = false;

  for (const range of ranges) {
    if (emitted >= DEFAULT_MAX_UNIFIED_OUTPUT_LINES) {
      truncated = true;
      break;
    }
    const slice = numbered.slice(range.start, range.end + 1);
    const allowed = slice.slice(0, DEFAULT_MAX_UNIFIED_OUTPUT_LINES - emitted);
    if (allowed.length < slice.length) truncated = true;
    emitted += allowed.length;

    const firstOld = slice.find((l) => l.oldLine !== null)?.oldLine ?? 1;
    const firstNew = slice.find((l) => l.newLine !== null)?.newLine ?? 1;
    const oldCount = slice.filter((l) => l.type !== 'add').length;
    const newCount = slice.filter((l) => l.type !== 'remove').length;

    hunks.push({
      oldStart: firstOld,
      oldCount,
      newStart: firstNew,
      newCount,
      lines: allowed,
    });
  }

  return { hunks, additions, deletions, truncated };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function getByDotPath(obj: Record<string, unknown>, dotPath: string): { found: boolean; value: unknown } {
  const parts = dotPath.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') {
      return { found: false, value: undefined };
    }
    if (!isPlainObject(cur) || !Object.prototype.hasOwnProperty.call(cur, part)) {
      return { found: false, value: undefined };
    }
    cur = cur[part];
  }
  return { found: true, value: cur };
}

function setByDotPath(obj: Record<string, unknown>, dotPath: string, value: unknown): void {
  const parts = dotPath.split('.').filter(Boolean);
  if (parts.length === 0) return;
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') return;
    if (!isPlainObject(cur[part])) {
      cur[part] = {};
    }
    cur = cur[part] as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1];
  if (leaf === '__proto__' || leaf === 'constructor' || leaf === 'prototype') return;
  cur[leaf] = cloneJson(value);
}

function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (isPlainObject(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicalJson(value[key]);
    }
    return sorted;
  }
  return value;
}

function deepEqualJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonicalJson(a)) === JSON.stringify(canonicalJson(b));
}

/**
 * 3-way object merge for flat/nested JSON maps (e.g., package.json dependencies).
 */
function mergeJsonObjects(
  baseObj: Record<string, unknown> | null,
  localObj: Record<string, unknown>,
  remoteObj: Record<string, unknown>,
  prefix: string,
  conflicts: string[],
): Record<string, unknown> {
  const keys = new Set<string>([
    ...Object.keys(baseObj ?? {}),
    ...Object.keys(localObj),
    ...Object.keys(remoteObj),
  ]);
  const out: Record<string, unknown> = {};

  for (const key of keys) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const pathKey = prefix ? `${prefix}.${key}` : key;
    const hasB = baseObj ? Object.prototype.hasOwnProperty.call(baseObj, key) : false;
    const hasL = Object.prototype.hasOwnProperty.call(localObj, key);
    const hasR = Object.prototype.hasOwnProperty.call(remoteObj, key);
    const bVal = hasB ? baseObj?.[key] : undefined;
    const lVal = hasL ? localObj[key] : undefined;
    const rVal = hasR ? remoteObj[key] : undefined;

    if (!baseObj) {
      // Without base, remote takes precedence (caller applies preserved/blocked keys afterwards)
      if (hasR) out[key] = cloneJson(rVal);
      continue;
    }

    const lChanged = hasB !== hasL || !deepEqualJson(bVal, lVal);
    const rChanged = hasB !== hasR || !deepEqualJson(bVal, rVal);

    if (!lChanged && !rChanged) {
      if (hasB) out[key] = cloneJson(bVal);
    } else if (lChanged && !rChanged) {
      if (hasL) out[key] = cloneJson(lVal);
    } else if (!lChanged && rChanged) {
      if (hasR) out[key] = cloneJson(rVal);
    } else if (hasL === hasR && deepEqualJson(lVal, rVal)) {
      if (hasL) out[key] = cloneJson(lVal);
    } else if (isPlainObject(lVal) && isPlainObject(rVal)) {
      out[key] = mergeJsonObjects(
        isPlainObject(bVal) ? bVal : {},
        lVal,
        rVal,
        pathKey,
        conflicts,
      );
    } else {
      conflicts.push(pathKey);
      if (hasR) out[key] = cloneJson(rVal);
    }
  }

  return out;
}

export interface JsonPolicyPullResult {
  ok: boolean;
  mergedText: string;
  notes: string[];
  conflictKeys: string[];
  envOnlyDiff: boolean;
}

/**
 * Applies a json-preserve-keys policy when pulling a JSON file (such as package.json).
 * Preserves environment-specific keys from local, strips blocked nested keys,
 * and reports whether local and remote differed solely in those managed keys.
 */
export function applyJsonPreserveKeysOnPull(
  baseText: string | null,
  localText: string,
  remoteText: string,
  rule: JsonPreserveKeysRule,
): JsonPolicyPullResult {
  let localObj: unknown;
  let remoteObj: unknown;
  let baseObj: unknown = null;
  try {
    localObj = JSON.parse(localText);
    remoteObj = JSON.parse(remoteText);
    if (baseText !== null) {
      baseObj = JSON.parse(baseText);
    }
  } catch {
    return {
      ok: false,
      mergedText: localText,
      notes: ['JSON inválido para aplicar política de preservação de chaves.'],
      conflictKeys: ['<root>'],
      envOnlyDiff: false,
    };
  }

  if (!isPlainObject(localObj) || !isPlainObject(remoteObj)) {
    return {
      ok: false,
      mergedText: localText,
      notes: ['A política de preservação exige um objeto JSON na raiz.'],
      conflictKeys: ['<root>'],
      envOnlyDiff: false,
    };
  }

  const preserveSet = new Set(rule.preserveKeysOnPull ?? []);
  const blockedMap = rule.blockObjectKeysOnPull ?? {};
  const rawConflicts: string[] = [];

  const merged = mergeJsonObjects(
    isPlainObject(baseObj) ? baseObj : null,
    localObj,
    remoteObj,
    '',
    rawConflicts,
  );

  const notes: string[] = [];

  for (const dotPath of preserveSet) {
    const localLookup = getByDotPath(localObj, dotPath);
    const mergedLookup = getByDotPath(merged, dotPath);
    if (localLookup.found) {
      if (!mergedLookup.found || !deepEqualJson(localLookup.value, mergedLookup.value)) {
        setByDotPath(merged, dotPath, localLookup.value);
        notes.push(`Preservado localmente: ${dotPath}`);
      }
    }
  }

  for (const [parentKey, blockedKeys] of Object.entries(blockedMap)) {
    if (parentKey === '__proto__' || parentKey === 'constructor' || parentKey === 'prototype') {
      continue;
    }
    const container = merged[parentKey];
    if (!isPlainObject(container)) continue;
    for (const blocked of blockedKeys) {
      if (Object.prototype.hasOwnProperty.call(container, blocked)) {
        delete container[blocked];
        notes.push(`Removido pela política do ambiente: ${parentKey}.${blocked}`);
      }
    }
  }

  // Filter out conflicts on keys explicitly governed by preserve/block rules
  const unresolvedConflicts = rawConflicts.filter((key) => {
    if (preserveSet.has(key)) return false;
    for (const [parentKey, blockedKeys] of Object.entries(blockedMap)) {
      if (blockedKeys.some((bk) => key === `${parentKey}.${bk}`)) return false;
    }
    return true;
  });

  const indent = rule.indent ?? 2;
  const mergedText = `${JSON.stringify(merged, null, indent)}\n`;
  const envOnlyDiff = deepEqualJson(merged, localObj);

  return {
    ok: unresolvedConflicts.length === 0,
    mergedText,
    notes,
    conflictKeys: unresolvedConflicts,
    envOnlyDiff,
  };
}

export function inspectJsonPushWarnings(
  localText: string,
  remoteText: string,
  rule: JsonPreserveKeysRule,
): { notes: string[]; envOnlyDiff: boolean } {
  const pullCheck = applyJsonPreserveKeysOnPull(null, localText, remoteText, rule);
  if (!pullCheck.ok) {
    return { notes: [], envOnlyDiff: false };
  }
  const notes: string[] = [];
  try {
    const localObj = JSON.parse(localText);
    const remoteObj = JSON.parse(remoteText);
    if (isPlainObject(localObj) && isPlainObject(remoteObj)) {
      for (const dotPath of rule.warnOnPushKeys ?? []) {
        const l = getByDotPath(localObj, dotPath);
        const r = getByDotPath(remoteObj, dotPath);
        if (l.found !== r.found || !deepEqualJson(l.value, r.value)) {
          notes.push(`Alteração sensível de ambiente em ${dotPath}`);
        }
      }
    }
  } catch {
    return { notes: [], envOnlyDiff: false };
  }
  if (pullCheck.envOnlyDiff && notes.length === 0) {
    notes.push('Diferença restrita às chaves/pacotes gerenciados pelo ambiente.');
  }
  return { notes, envOnlyDiff: pullCheck.envOnlyDiff };
}
