export type AnalyzerProtocol = 'HL7' | 'ASTM';

export interface ParsedAnalyzerObservation {
  sampleIdentifier: string;
  testCode: string;
  resultValue: string;
  unit?: string;
  rawFlag?: string;
}

export interface ParsedAnalyzerMessage {
  protocol: AnalyzerProtocol;
  analyzerId?: string;
  messageControlId?: string;
  observations: ParsedAnalyzerObservation[];
}

function cleanAstmControlChars(raw: string): string {
  // Strip STX (\x02), ETX (\x03), EOT (\x04), ENQ (\x05), ETB (\x17) and frame checksums
  return raw
    .replace(/\x02\d?/g, '')
    .replace(/\x03[0-9A-Fa-f]{0,2}/g, '')
    .replace(/[\x04\x05\x06\x15\x17]/g, '');
}

export function parseHl7OruR01(raw: string): ParsedAnalyzerMessage {
  const lines = raw
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let analyzerId: string | undefined;
  let messageControlId: string | undefined;
  let currentSampleId = '';
  const observations: ParsedAnalyzerObservation[] = [];

  for (const line of lines) {
    const fields = line.split('|');
    const seg = fields[0]?.toUpperCase();

    if (seg === 'MSH') {
      analyzerId = fields[2]?.split('^')[0]?.trim() || undefined;
      messageControlId = fields[9]?.trim() || undefined;
    } else if (seg === 'SPM') {
      const spmId = fields[2]?.split('^')[0]?.trim();
      if (spmId) currentSampleId = spmId;
    } else if (seg === 'OBR') {
      const filler = fields[3]?.split('^')[0]?.trim();
      const placer = fields[2]?.split('^')[0]?.trim();
      currentSampleId = filler || placer || currentSampleId;
    } else if (seg === 'OBX') {
      const testField = fields[3] ?? '';
      const testCode = testField.split('^')[0]?.trim() || '';
      const resultValue = fields[5]?.trim() ?? '';
      const unit = fields[6]?.trim() || undefined;
      const rawFlag = fields[8]?.trim() || undefined;

      if (currentSampleId && testCode && resultValue !== '') {
        observations.push({
          sampleIdentifier: currentSampleId,
          testCode,
          resultValue,
          unit,
          rawFlag,
        });
      }
    }
  }

  return {
    protocol: 'HL7',
    analyzerId,
    messageControlId,
    observations,
  };
}

export function parseAstmMessage(raw: string): ParsedAnalyzerMessage {
  const cleaned = cleanAstmControlChars(raw);
  const lines = cleaned
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let analyzerId: string | undefined;
  let currentSampleId = '';
  const observations: ParsedAnalyzerObservation[] = [];

  for (const line of lines) {
    // Handle optional ASTM frame number prefix like "1H|" or "2P|"
    const normalized = line.replace(/^\d+([HPORCL]\|)/, '$1');
    const fields = normalized.split('|');
    const rec = fields[0]?.toUpperCase();

    if (rec === 'H') {
      analyzerId = fields[4]?.split('^')[0]?.trim() || undefined;
    } else if (rec === 'O') {
      // O|seq|SpecimenID|InstrumentSpecimenID|...
      const specId = fields[2]?.split('^')[0]?.trim();
      const instId = fields[3]?.split('^')[0]?.trim();
      currentSampleId = specId || instId || currentSampleId;
    } else if (rec === 'R') {
      // R|seq|^^^TestCode^...|Value|Units|RefRange|AbnormalFlags|...
      const universalTestId = fields[2] ?? '';
      const testParts = universalTestId
        .split('^')
        .map((p) => p.trim())
        .filter(Boolean);
      const testCode = testParts[0] || '';
      const resultValue = fields[3]?.trim() ?? '';
      const unit = fields[4]?.trim() || undefined;
      const rawFlag = fields[6]?.trim() || undefined;

      if (currentSampleId && testCode && resultValue !== '') {
        observations.push({
          sampleIdentifier: currentSampleId,
          testCode,
          resultValue,
          unit,
          rawFlag,
        });
      }
    }
  }

  return {
    protocol: 'ASTM',
    analyzerId,
    observations,
  };
}

export function parseAnalyzerMessage(raw: string): ParsedAnalyzerMessage {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { protocol: 'HL7', observations: [] };
  }

  if (trimmed.startsWith('MSH|') || /\nMSH\|/.test(trimmed) || /\rMSH\|/.test(trimmed)) {
    return parseHl7OruR01(trimmed);
  }

  return parseAstmMessage(trimmed);
}

export function buildHl7Ack(messageControlId?: string, analyzerId?: string): string {
  const now = new Date()
    .toISOString()
    .replace(/[-:T.Z]/g, '')
    .slice(0, 14);
  const ctrl = messageControlId || `ACK${now}`;
  return [
    `MSH|^~\\&|eLIS|LAB|${analyzerId || 'ANALYZER'}||${now}||ACK^R01|${ctrl}|P|2.5`,
    `MSA|AA|${ctrl}|Message accepted`,
  ].join('\r');
}
