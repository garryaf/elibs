import {
  buildEncounterPayload,
  buildServiceRequestPayload,
  buildSpecimenPayload,
  buildObservationPayload,
  buildDiagnosticReportPayload,
} from '../satusehat-fhir.mapper';

describe('SATUSEHAT FHIR R4 Mapper', () => {
  it('builds valid Encounter, ServiceRequest, Specimen, Observation, and DiagnosticReport payloads with LOINC & UCUM', () => {
    const now = new Date('2026-12-06T10:00:00.000Z');
    const enc = buildEncounterPayload({
      visitNumber: 'VST-2026-001',
      orgId: 'org-123',
      clinicName: 'Lab Utama',
      patientIhs: 'P1000001',
      patientName: 'Budi',
      startedAt: now,
    });
    expect(enc.resourceType).toBe('Encounter');
    expect(enc.subject.reference).toBe('Patient/P1000001');

    const sr = buildServiceRequestPayload({
      orderNumber: 'ORD-001',
      detailId: 'det-1',
      orgId: 'org-123',
      patientIhs: 'P1000001',
      encounterId: 'enc-1',
      loincCode: '718-7',
      loincDisplay: 'Hemoglobin [Mass/volume] in Blood',
      testCode: 'HGB',
      testName: 'Hemoglobin',
      authoredOn: now,
    });
    expect(sr.code.coding[0].system).toBe('http://loinc.org');
    expect(sr.code.coding[0].code).toBe('718-7');

    const spec = buildSpecimenPayload({
      barcode: 'BC-001',
      sampleTypeCode: 'WB',
      orgId: 'org-123',
      patientIhs: 'P1000001',
      serviceRequestIds: ['sr-1'],
      collectedAt: now,
    });
    expect(spec.resourceType).toBe('Specimen');
    expect(spec.request[0].reference).toBe('ServiceRequest/sr-1');

    const obs = buildObservationPayload({
      detailId: 'det-1',
      orgId: 'org-123',
      patientIhs: 'P1000001',
      encounterId: 'enc-1',
      serviceRequestId: 'sr-1',
      specimenId: 'spec-1',
      loincCode: '718-7',
      loincDisplay: 'Hemoglobin [Mass/volume] in Blood',
      resultValue: '14.5',
      unit: 'g/dL',
      ucumUnit: 'g/dL',
      flag: 'NORMAL',
      effectiveAt: now,
    });
    expect((obs as any).valueQuantity).toEqual({
      value: 14.5,
      unit: 'g/dL',
      system: 'http://unitsofmeasure.org',
      code: 'g/dL',
    });

    const dr = buildDiagnosticReportPayload({
      orderNumber: 'ORD-001',
      orgId: 'org-123',
      patientIhs: 'P1000001',
      encounterId: 'enc-1',
      serviceRequestIds: ['sr-1'],
      specimenIds: ['spec-1'],
      observationIds: ['obs-1'],
      conclusion: 'Normal',
      issuedAt: now,
    });
    expect(dr.resourceType).toBe('DiagnosticReport');
    expect(dr.result).toEqual([{ reference: 'Observation/obs-1' }]);
  });
});
