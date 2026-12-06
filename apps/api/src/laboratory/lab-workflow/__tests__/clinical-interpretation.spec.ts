import { buildClinicalInterpretationDraft } from '../clinical-interpretation.helper';

describe('Clinical Interpretation Draft Helper', () => {
  it('returns normal summary when all parameters are NORMAL', () => {
    const res = buildClinicalInterpretationDraft(
      [
        { testCode: 'HGB', testName: 'Hemoglobin', resultValue: '14.2', unit: 'g/dL', flag: 'NORMAL' },
        { testCode: 'WBC', testName: 'Leukosit', resultValue: '7.5', unit: '10^3/uL', flag: 'NORMAL' },
      ],
      [],
    );
    expect(res.summary.criticalCount).toBe(0);
    expect(res.summary.abnormalCount).toBe(0);
    expect(res.draft).toContain('batas nilai rujukan normal');
  });

  it('summarizes CRITICAL, HIGH/LOW patterns, and Delta Check alerts', () => {
    const res = buildClinicalInterpretationDraft(
      [
        { testCode: 'GLU', testName: 'Glukosa Sewaktu', resultValue: '420', unit: 'mg/dL', flag: 'CRITICAL' },
        { testCode: 'HGB', testName: 'Hemoglobin', resultValue: '9.5', unit: 'g/dL', flag: 'LOW' },
        { testCode: 'WBC', testName: 'Leukosit', resultValue: '15.2', unit: '10^3/uL', flag: 'HIGH' },
      ],
      [
        {
          testName: 'Hemoglobin',
          currentValue: '9.5',
          previousValue: '13.0',
          percentageChange: -26.9,
          thresholdExceeded: true,
        },
      ],
    );
    expect(res.summary.criticalCount).toBe(1);
    expect(res.summary.abnormalCount).toBe(2);
    expect(res.summary.deltaAlertCount).toBe(1);
    expect(res.draft).toContain('PERHATIAN NILAI KRITIS: Glukosa Sewaktu');
    expect(res.draft).toContain('indikasi anemia');
    expect(res.draft).toContain('leukositosis');
    expect(res.draft).toContain('Delta Check signifikan');
  });
});
