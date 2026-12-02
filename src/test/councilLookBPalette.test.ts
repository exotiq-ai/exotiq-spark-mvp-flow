import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Look pass, area B (Pulse, MotorIQ, FleetCopilot, Vault, Margin and the charts): the owner chose Gulf Blue as
// the primary and one orange accent, with green / amber / red for status only. These files must take colour from
// the design tokens, so a literal Tailwind palette class, a decorative gradient or a glass blur is a regression.

const ROOT = join(__dirname, '..');
const DASHBOARD_FILES = [
  'PulseEnhanced',
  'MotorIQEnhanced',
  'CoreEnhanced',
  'VaultEnhanced',
  'MarginEnhanced',
  'PaymentsSection',
  'VerificationSection',
  'DamageClaimsSection',
  'AwaitingSignatureBanner',
  'PricingCalendar',
  'DemandForecastCard',
  'EventImpactOverview',
  'ModuleHeader',
].map((name) => join(ROOT, 'components/dashboard', `${name}.tsx`));
const FOLDERS = ['dashboard/pulse', 'margin', 'motoriq', 'maps', 'rari', 'pricing', 'charts'];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const files = [...DASHBOARD_FILES, ...FOLDERS.flatMap((folder) => walk(join(ROOT, 'components', folder)))]
  .filter((path) => path.endsWith('.tsx'))
  // The dashboard home's revenue chart belongs to the shell pass.
  .filter((path) => !path.endsWith('charts/RevenueLineChart.tsx'));

const offenders = (pattern: RegExp) =>
  files.flatMap((path) =>
    readFileSync(path, 'utf8')
      .split('\n')
      .map((line, index) => ({ line, where: `${path.replace(`${ROOT}/`, '')}:${index + 1}` }))
      .filter(({ line }) => pattern.test(line))
      .map(({ where, line }) => `${where}  ${line.trim().slice(0, 120)}`),
  );

describe('area B takes its colour from the tokens', () => {
  it('covers the files of the five modules and the charts', () => {
    expect(files.length).toBeGreaterThan(80);
  });

  it('has no literal Tailwind palette class for brand or state', () => {
    expect(
      offenders(
        /\b(?:bg|text|border|ring|from|via|to|fill|stroke|decoration|outline|divide)-(?:purple|violet|indigo|blue|emerald|teal|amber|orange|green|red|yellow|pink|rose|sky|cyan|slate|gray|zinc)-\d{2,3}\b/,
      ),
    ).toEqual([]);
  });

  it('has no fixed white or black text or fill in place of a token', () => {
    expect(offenders(/\b(?:text|bg)-(?:white|black)\b/)).toEqual([]);
  });

  it('has no decorative gradient, glass blur, glow or premium card class', () => {
    expect(
      offenders(/bg-gradient-|backdrop-blur|glass-card|card-premium|card-module|btn-premium|hover-scale|animate-rari-glow|shadow-glow/),
    ).toEqual([]);
  });

  it('has no colour bar down one side of a box', () => {
    expect(offenders(/\bborder-l-[248]\b/)).toEqual([]);
  });

  it('writes status words in the text-safe status tokens, not the fill colours', () => {
    // text-success / text-warning / text-destructive are the fill hues; on white they fail contrast for words.
    expect(offenders(/(?<![\w-])text-(?:success|warning|destructive)(?![\w/-])|text-warning-tinted/)).toEqual([]);
  });

  it('does not use the legacy Rari teal / blue or the old brand aliases', () => {
    expect(offenders(/\b(?:bg|text|border|ring|from|to)-(?:rari-teal|rari-blue|gulf-blue|performance-orange)\b/)).toEqual([]);
  });

  it('keeps text at 12 px or more', () => {
    expect(offenders(/text-\[(?:[0-9]|1[01])px\]/)).toEqual([]);
  });
});
