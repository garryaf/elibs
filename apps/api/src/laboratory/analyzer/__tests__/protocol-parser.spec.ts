import { parseAnalyzerMessage, buildHl7Ack } from '../protocol-parser';

describe('Analyzer Protocol Parser (HL7 ORU^R01 & ASTM E1394)', () => {
  it('parses HL7 v2 ORU^R01 message with OBR specimen barcode and multiple OBX results', () => {
    const hl7 = [
      'MSH|^~\\&|SYSMEX_XN|LAB|eLIS|CORE|20261206120000||ORU^R01|MSG001|P|2.5',
      'PID|1||MRN001||BUDI SANTOSO||19900101|M',
      'OBR|1|ORD-001|BC-2026-0001|CBC^Complete Blood Count',
      'OBX|1|NM|WBC^White Blood Cell||12.5|10^3/uL|4.0-10.0|H|||F',
      'OBX|2|NM|HGB^Hemoglobin||14.2|g/dL|13.0-17.0|N|||F',
    ].join('\r');

    const parsed = parseAnalyzerMessage(hl7);
    expect(parsed.protocol).toBe('HL7');
    expect(parsed.analyzerId).toBe('SYSMEX_XN');
    expect(parsed.messageControlId).toBe('MSG001');
    expect(parsed.observations).toHaveLength(2);
    expect(parsed.observations[0]).toEqual({
      sampleIdentifier: 'BC-2026-0001',
      testCode: 'WBC',
      resultValue: '12.5',
      unit: '10^3/uL',
      rawFlag: 'H',
    });
    expect(parsed.observations[1]).toEqual({
      sampleIdentifier: 'BC-2026-0001',
      testCode: 'HGB',
      resultValue: '14.2',
      unit: 'g/dL',
      rawFlag: 'N',
    });

    const ack = buildHl7Ack(parsed.messageControlId, parsed.analyzerId);
    expect(ack).toContain('MSA|AA|MSG001|Message accepted');
  });

  it('parses ASTM E1394 message with O specimen ID and R result records', () => {
    const astm = [
      'H|\\^&|||COBAS_C311|||||||P|1|20261206120500',
      'P|1||MRN002||SITI AMINAH',
      'O|1|BC-2026-0002||^^^GLU^Glucose',
      'R|1|^^^GLU^1|245|mg/dL|70-110|H||F',
      'R|2|^^^CHOL^1|185|mg/dL|<200|N||F',
      'L|1|N',
    ].join('\n');

    const parsed = parseAnalyzerMessage(astm);
    expect(parsed.protocol).toBe('ASTM');
    expect(parsed.analyzerId).toBe('COBAS_C311');
    expect(parsed.observations).toHaveLength(2);
    expect(parsed.observations[0]).toEqual({
      sampleIdentifier: 'BC-2026-0002',
      testCode: 'GLU',
      resultValue: '245',
      unit: 'mg/dL',
      rawFlag: 'H',
    });
    expect(parsed.observations[1]).toEqual({
      sampleIdentifier: 'BC-2026-0002',
      testCode: 'CHOL',
      resultValue: '185',
      unit: 'mg/dL',
      rawFlag: 'N',
    });
  });
});
