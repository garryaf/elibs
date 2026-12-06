export interface ClinicalDetailInput {
  testCode: string;
  testName: string;
  resultValue: string | null;
  unit?: string | null;
  flag?: string | null;
}

export interface ClinicalDeltaInput {
  testName: string;
  currentValue: string | null;
  previousValue: number | string | null;
  percentageChange: number | null;
  thresholdExceeded: boolean;
}

export function buildClinicalInterpretationDraft(
  details: ClinicalDetailInput[],
  deltas: ClinicalDeltaInput[],
): {
  draft: string;
  summary: {
    total: number;
    criticalCount: number;
    abnormalCount: number;
    deltaAlertCount: number;
  };
} {
  const critical = details.filter((d) => d.flag === 'CRITICAL');
  const high = details.filter((d) => d.flag === 'HIGH');
  const low = details.filter((d) => d.flag === 'LOW');
  const abnormalOther = details.filter((d) => d.flag === 'ABNORMAL');
  const deltaAlerts = deltas.filter((d) => d.thresholdExceeded);

  const lines: string[] = [];

  if (
    critical.length === 0 &&
    high.length === 0 &&
    low.length === 0 &&
    abnormalOther.length === 0
  ) {
    lines.push(
      'Seluruh parameter pemeriksaan laboratorium berada dalam batas nilai rujukan normal.',
    );
  } else {
    if (critical.length > 0) {
      const list = critical
        .map(
          (d) =>
            `${d.testName} (${d.resultValue ?? '-'}${d.unit ? ` ${d.unit}` : ''})`,
        )
        .join(', ');
      lines.push(
        `PERHATIAN NILAI KRITIS: ${list}. Disarankan korelasi klinis dan tindak lanjut segera.`,
      );
    }

    if (high.length > 0) {
      const list = high
        .map(
          (d) =>
            `${d.testName} meningkat (${d.resultValue ?? '-'}${d.unit ? ` ${d.unit}` : ''})`,
        )
        .join('; ');
      lines.push(`Peningkatan parameter: ${list}.`);
    }

    if (low.length > 0) {
      const list = low
        .map(
          (d) =>
            `${d.testName} menurun (${d.resultValue ?? '-'}${d.unit ? ` ${d.unit}` : ''})`,
        )
        .join('; ');
      lines.push(`Penurunan parameter: ${list}.`);
    }

    if (abnormalOther.length > 0) {
      const list = abnormalOther
        .map((d) => `${d.testName}: ${d.resultValue ?? '-'}`)
        .join('; ');
      lines.push(`Temuan kualitatif/abnormal: ${list}.`);
    }

    // Simple rule-based clinical pattern hints
    const hints: string[] = [];
    const hasHigh = (kw: string) =>
      high.some(
        (d) =>
          d.testCode.toUpperCase().includes(kw) ||
          d.testName.toUpperCase().includes(kw),
      );
    const hasLow = (kw: string) =>
      low.some(
        (d) =>
          d.testCode.toUpperCase().includes(kw) ||
          d.testName.toUpperCase().includes(kw),
      );

    if (hasLow('HGB') || hasLow('HB') || hasLow('HEMOGLOBIN')) {
      hints.push('indikasi anemia (perlu evaluasi indeks eritrosit/klinis)');
    }
    if (hasHigh('WBC') || hasHigh('LEUKO')) {
      hints.push('leukositosis (pertimbangkan proses infeksi/inflamasi)');
    }
    if (hasLow('PLT') || hasLow('TROMBO')) {
      hints.push('trombositopenia (pantau tanda perdarahan/evaluasi ulang)');
    }
    if (hasHigh('GLU') || hasHigh('GLUKOSA') || hasHigh('HBA1C')) {
      hints.push('hiperglikemia / evaluasi kontrol glikemik');
    }
    if (hasHigh('CHOL') || hasHigh('LDL') || hasHigh('TG') || hasHigh('TRIG')) {
      hints.push('dislipidemia / evaluasi profil lipid');
    }
    if (hasHigh('CREAT') || hasHigh('UREA') || hasHigh('UREUM')) {
      hints.push('peningkatan penanda fungsi ginjal');
    }
    if (hasHigh('SGOT') || hasHigh('SGPT') || hasHigh('AST') || hasHigh('ALT')) {
      hints.push('peningkatan enzim hati');
    }

    if (hints.length > 0) {
      lines.push(`Kesan awal: ${hints.join('; ')}.`);
    }
  }

  if (deltaAlerts.length > 0) {
    const deltaList = deltaAlerts
      .map((d) => {
        const pct =
          d.percentageChange !== null
            ? `${d.percentageChange > 0 ? '+' : ''}${d.percentageChange.toFixed(1)}%`
            : 'signifikan';
        return `${d.testName} (${d.previousValue ?? '-'} -> ${d.currentValue ?? '-'}, ${pct})`;
      })
      .join('; ');
    lines.push(`Delta Check signifikan vs pemeriksaan sebelumnya: ${deltaList}.`);
  }

  lines.push(
    '[Draft otomatis — mohon verifikasi dengan kondisi klinis pasien sebelum validasi akhir]',
  );

  return {
    draft: lines.join('\n'),
    summary: {
      total: details.length,
      criticalCount: critical.length,
      abnormalCount: high.length + low.length + abnormalOther.length,
      deltaAlertCount: deltaAlerts.length,
    },
  };
}
