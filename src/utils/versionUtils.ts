/** Helpers for the "upload several ZIP versions" feature: detect, sort and name versions. */

export type VersionInfo = { version: string; numbers: number[]; preRank: number };

const PRE_RANK: Record<string, number> = { alpha: 0, a: 0, beta: 1, b: 1, pre: 2, preview: 2, rc: 3 };

/** Name of the ZIP without its extension and without a trailing " (2)" style copy marker. */
export function baseNameOfZip(fileName: string): string {
  return fileName.replace(/\.zip$/i, '').replace(/\s*\(\d+\)$/, '').trim() || 'version';
}

/**
 * Finds a version in a file name. Examples: "app-v1.2.3.zip" -> "1.2.3", "project_2.0-rc1.zip" -> "2.0-rc1",
 * "release 12.zip" -> "12". Falls back to the plain file name when no number is present.
 */
export function detectVersion(fileName: string): string {
  const name = baseNameOfZip(fileName);
  const suffix = '(?:[-_.]?(?:alpha|beta|rc|pre|preview)[.-]?\\d*)?';
  const patterns = [
    new RegExp(`[vV](\\d+(?:\\.\\d+)*${suffix})`),       // v1.2.3
    new RegExp(`(\\d+(?:\\.\\d+)+${suffix})`),            // 1.2.3
    new RegExp(`(\\d+${suffix})`)                         // 7
  ];
  for (const pattern of patterns) {
    const match = name.match(pattern);
    if (match) return match[1].replace(/^[-_.]+/, '');
  }
  return name;
}

export function parseVersion(version: string): VersionInfo {
  const core = version.match(/^\d+(?:\.\d+)*/);
  const numbers = core ? core[0].split('.').map((part) => parseInt(part, 10)) : [];
  const pre = version.slice(core ? core[0].length : 0).toLowerCase().match(/(alpha|beta|preview|pre|rc|a|b)/);
  return { version, numbers, preRank: pre ? PRE_RANK[pre[1]] ?? 0 : 99 }; // 99 = final release, sorts after pre-releases
}

export function compareVersions(a: string, b: string): number {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (va.numbers.length && vb.numbers.length) {
    const length = Math.max(va.numbers.length, vb.numbers.length);
    for (let i = 0; i < length; i += 1) {
      const diff = (va.numbers[i] ?? 0) - (vb.numbers[i] ?? 0);
      if (diff) return diff;
    }
    if (va.preRank !== vb.preRank) return va.preRank - vb.preRank;
    return 0;
  }
  if (va.numbers.length) return -1;   // versioned names first
  if (vb.numbers.length) return 1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/** Comparator for items with a version and a file name (ties fall back to natural file-name order). */
export function compareByVersionThenName(a: { version: string; name: string }, b: { version: string; name: string }): number {
  return compareVersions(a.version, b.version) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

const slug = (value: string) => value.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');

/** Replaces {version}, {name}, {n} and {total}. */
export function expandTemplate(template: string, values: { version: string; name: string; n: number; total: number }): string {
  return template
    .replace(/\{version\}/gi, values.version)
    .replace(/\{name\}/gi, values.name)
    .replace(/\{n\}/gi, String(values.n))
    .replace(/\{total\}/gi, String(values.total));
}

export function tagFromVersion(version: string): string {
  const clean = slug(version);
  if (!clean) return 'v0';
  return /^[vV]\d/.test(clean) ? `v${clean.slice(1)}` : /^\d/.test(clean) ? `v${clean}` : clean;
}

export function folderFromVersion(pattern: string, values: { version: string; name: string; n: number; total: number }): string {
  const expanded = expandTemplate(pattern, values).split('/').map(slug).filter(Boolean).join('/');
  return expanded || `version-${values.n}`;
}

export function isPreRelease(version: string): boolean {
  return /(alpha|beta|preview|pre|rc)/i.test(version.replace(/^\d+(?:\.\d+)*/, ''));
}
