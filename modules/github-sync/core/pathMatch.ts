/**
 * Pure, runtime-agnostic (browser + Node) repository path normalization and glob matching.
 */
export function normalizeRepoPath(relPath: string): string {
  return relPath.replace(/\\/g, '/').replace(/^\.\//, '');
}

export function matchesPolicyPattern(relPath: string, pattern: string): boolean {
  const normPath = normalizeRepoPath(relPath).toLowerCase();
  const normPattern = normalizeRepoPath(pattern).toLowerCase().trim();
  if (!normPattern) return false;

  if (normPattern.endsWith('/**')) {
    const prefix = normPattern.slice(0, -2);
    return normPath.startsWith(prefix);
  }
  if (normPattern.startsWith('**/')) {
    const suffix = normPattern.slice(3);
    return normPath === suffix || normPath.endsWith(`/${suffix}`);
  }
  if (normPattern.includes('*')) {
    const escaped = normPattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '.*')
      .replace(/\*/g, '[^/]*');
    return new RegExp(`^${escaped}$`).test(normPath);
  }
  return normPath === normPattern;
}
