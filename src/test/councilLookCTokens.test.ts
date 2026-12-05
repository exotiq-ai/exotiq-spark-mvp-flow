import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Look brief, area C (Team Hub, the chat panel, Settings and the import wizard): colour comes from tokens.
// Gulf Blue is `primary`, Performance Orange is `accent` and has one job here (the active tab underline);
// green, amber and red are status only. A literal palette class, an old "premium" helper or a dark-grey
// `secondary` slab in these files is a regression.

const ROOT = join(__dirname, '..', 'components');

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith('.tsx') ? [path] : [];
  });

const files = [
  ...walk(join(ROOT, 'dashboard', 'settings')),
  ...walk(join(ROOT, 'settings')),
  ...walk(join(ROOT, 'import')),
  ...walk(join(ROOT, 'messaging')),
  ...readdirSync(join(ROOT, 'dashboard'))
    .filter((name) => /^(Team(Hub|ActivityDashboard|DirectorySection|InvitationsSection|GroupsPanel)|RoleAuditLogSection)\.tsx$/.test(name))
    .map((name) => join(ROOT, 'dashboard', name)),
];

const sources = files.map((path) => ({ path: path.slice(ROOT.length + 1), text: readFileSync(path, 'utf8') }));

const offenders = (pattern: RegExp) =>
  sources.flatMap(({ path, text }) =>
    text
      .split('\n')
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => pattern.test(line))
      .map(({ line, index }) => `${path}:${index + 1}: ${line.trim()}`),
  );

describe('area C uses colour tokens only', () => {
  it('covers the files it is meant to', () => {
    expect(sources.length).toBeGreaterThan(40);
    expect(sources.some((s) => s.path.endsWith('TeamHub.tsx'))).toBe(true);
    expect(sources.some((s) => s.path.endsWith('ImportWizard.tsx'))).toBe(true);
  });

  it('has no literal Tailwind palette classes', () => {
    const palette =
      /\b(?:text|bg|border|ring|from|to|via|fill|stroke|divide|outline|decoration|shadow)-(?:purple|violet|indigo|blue|emerald|teal|amber|orange|green|red|yellow|pink|rose|cyan|sky|lime|fuchsia)-\d{2,3}\b/;
    expect(offenders(palette)).toEqual([]);
  });

  it('uses orange (`accent`) only for the active tab underline', () => {
    const accentClass = /\b(?:text|bg|ring|from|to|via|fill|stroke)-accent\b|\bborder-accent\b/;
    const allowed = /border-accent(?![\w/-])/;
    expect(offenders(accentClass).filter((hit) => !allowed.test(hit))).toEqual([]);
    // … and that underline exists in both bars: drawn by the bar itself, or by the shared module tab bar
    // (src/components/common/ModuleTabs.tsx) when the page uses it.
    const sharedBar = readFileSync(join(ROOT, 'common', 'ModuleTabs.tsx'), 'utf8');
    expect(sharedBar).toMatch(/border-accent/);
    for (const path of ['dashboard/TeamHub.tsx', 'dashboard/settings/SettingsLayout.tsx']) {
      const text = sources.find((s) => s.path === path)?.text ?? '';
      expect(/border-accent/.test(text) || /\bModuleTabs\b/.test(text), path).toBe(true);
    }
  });

  it('has no "premium" helpers, gradient text or dark-grey secondary slabs', () => {
    expect(offenders(/\b(?:card-premium|btn-premium|bg-clip-text|text-transparent)\b/)).toEqual([]);
    expect(offenders(/variant=(?:"secondary"|\{[^}]*"secondary")|\bbg-secondary\b/)).toEqual([]);
  });

  it('does not lift or scale static rows on hover', () => {
    expect(offenders(/whileHover|hover:scale-|hover:-translate-y|hover:shadow-(?:md|lg|xl)/)).toEqual([]);
  });
});
