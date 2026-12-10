import { untouchedRate, type Doc } from '../model/document';
import type { PageAnalysis } from '../pipeline/analyze';
import { strings } from '../i18n';

/** What the analysis of the open document did, in numbers (Diagnostyka → Ostatnie otwarcie pliku). */
export interface MetricsSummary {
  pages: number;
  /** Average time per page (ms). */
  msPerPage: number;
  totalMs: number;
  rotations: Record<0 | 90 | 180 | 270, number>;
  /** Pages turned by the analysis (any rotation but 0). */
  turned: number;
  /** Pages straightened (a skew of at least 0.1°). */
  straightened: number;
  /** Pages flagged to check. */
  flagged: number;
  meanConfidence: number;
  errors: number;
  lastError?: string;
}

export function createMetrics(): { record(a: PageAnalysis): void; summary(): MetricsSummary; report(doc: Doc, device: string): string } {
  const records: PageAnalysis[] = [];
  const summary = (): MetricsSummary => {
    const n = records.length;
    const totalMs = records.reduce((s, r) => s + r.ms, 0);
    const rotations: MetricsSummary['rotations'] = { 0: 0, 90: 0, 180: 0, 270: 0 };
    for (const r of records) rotations[r.rotation]++;
    const failed = records.filter((r) => r.error !== undefined);
    return {
      pages: n,
      msPerPage: n ? totalMs / n : 0,
      totalMs,
      rotations,
      turned: n - rotations[0],
      straightened: records.filter((r) => Math.abs(r.skewDeg) >= 0.1).length,
      flagged: records.filter((r) => r.flags.length > 0).length,
      meanConfidence: n ? records.reduce((s, r) => s + r.confidence, 0) / n : 0,
      errors: failed.length,
      lastError: failed.at(-1)?.error,
    };
  };
  return {
    record(a) {
      records.push(a);
    },
    summary,
    /** The analysis part of the copied report (in the app's language). */
    report(doc, device) {
      const m = summary();
      const flagged = (f: string) => records.filter((r) => (r.flags as string[]).includes(f)).length;
      return [
        `${strings.diagRDevice}: ${device}`,
        `${strings.diagRPages}: ${m.pages}`,
        `${strings.diagRAvg}: ${m.msPerPage.toFixed(0)} ms`,
        `${strings.diagRTotal}: ${m.totalMs.toFixed(0)} ms`,
        `${strings.diagRRot}: 0°=${m.rotations[0]}, 90°=${m.rotations[90]}, 180°=${m.rotations[180]}, 270°=${m.rotations[270]}`,
        `${strings.diagRConf}: ${m.meanConfidence.toFixed(2)}`,
        `${strings.diagRUntouched}: ${(untouchedRate(doc) * 100).toFixed(0)}%`,
        `${strings.diagRFlags}: check-orientation=${flagged('check-orientation')}, low-text=${flagged('low-text')}, blank=${flagged('blank')}`,
        `${strings.diagRErrors}: ${m.errors}`,
        ...(m.lastError ? [`${strings.diagRLastError}: ${m.lastError}`] : []),
      ].join('\n');
    },
  };
}
