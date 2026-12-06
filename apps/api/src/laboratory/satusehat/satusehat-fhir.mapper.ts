export interface FhirEncounterInput {
  visitNumber: string;
  orgId: string;
  clinicName: string;
  patientIhs: string;
  patientName: string;
  practitionerIhs?: string | null;
  practitionerName?: string | null;
  startedAt: Date;
}

export interface FhirServiceRequestInput {
  orderNumber: string;
  detailId: string;
  orgId: string;
  patientIhs: string;
  encounterId: string;
  loincCode: string;
  loincDisplay: string;
  testCode: string;
  testName: string;
  authoredOn: Date;
  practitionerIhs?: string | null;
}

export interface FhirSpecimenInput {
  barcode: string;
  sampleTypeCode: string;
  orgId: string;
  patientIhs: string;
  serviceRequestIds: string[];
  collectedAt?: Date | null;
}

export interface FhirObservationInput {
  detailId: string;
  orgId: string;
  patientIhs: string;
  encounterId: string;
  serviceRequestId: string;
  specimenId?: string | null;
  loincCode: string;
  loincDisplay: string;
  resultValue: string;
  unit?: string | null;
  ucumUnit?: string | null;
  flag?: string | null;
  effectiveAt: Date;
  practitionerIhs?: string | null;
}

export interface FhirDiagnosticReportInput {
  orderNumber: string;
  orgId: string;
  patientIhs: string;
  encounterId: string;
  serviceRequestIds: string[];
  specimenIds: string[];
  observationIds: string[];
  conclusion?: string | null;
  issuedAt: Date;
  practitionerIhs?: string | null;
}

export function buildEncounterPayload(input: FhirEncounterInput) {
  return {
    resourceType: 'Encounter',
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/encounter/${input.orgId}`,
        value: input.visitNumber,
      },
    ],
    status: 'finished',
    class: {
      system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
      code: 'AMB',
      display: 'ambulatory',
    },
    subject: {
      reference: `Patient/${input.patientIhs}`,
      display: input.patientName,
    },
    participant: input.practitionerIhs
      ? [
          {
            type: [
              {
                coding: [
                  {
                    system:
                      'http://terminology.hl7.org/CodeSystem/v3-ParticipationType',
                    code: 'ATND',
                    display: 'attender',
                  },
                ],
              },
            ],
            individual: {
              reference: `Practitioner/${input.practitionerIhs}`,
              display: input.practitionerName || undefined,
            },
          },
        ]
      : [],
    period: {
      start: input.startedAt.toISOString(),
      end: new Date().toISOString(),
    },
    serviceProvider: {
      reference: `Organization/${input.orgId}`,
      display: input.clinicName,
    },
    statusHistory: [
      {
        status: 'arrived',
        period: {
          start: input.startedAt.toISOString(),
          end: input.startedAt.toISOString(),
        },
      },
      {
        status: 'finished',
        period: {
          start: input.startedAt.toISOString(),
          end: new Date().toISOString(),
        },
      },
    ],
  };
}

export function buildServiceRequestPayload(input: FhirServiceRequestInput) {
  return {
    resourceType: 'ServiceRequest',
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/servicerequest/${input.orgId}`,
        value: `${input.orderNumber}-${input.testCode}`,
      },
    ],
    status: 'active',
    intent: 'original-order',
    category: [
      {
        coding: [
          {
            system: 'http://snomed.info/sct',
            code: '108252007',
            display: 'Laboratory procedure',
          },
        ],
      },
    ],
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: input.loincCode,
          display: input.loincDisplay || input.testName,
        },
      ],
      text: input.testName,
    },
    subject: {
      reference: `Patient/${input.patientIhs}`,
    },
    encounter: {
      reference: `Encounter/${input.encounterId}`,
    },
    authoredOn: input.authoredOn.toISOString(),
    ...(input.practitionerIhs
      ? {
          requester: {
            reference: `Practitioner/${input.practitionerIhs}`,
          },
        }
      : {}),
  };
}

export function buildSpecimenPayload(input: FhirSpecimenInput) {
  return {
    resourceType: 'Specimen',
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/specimen/${input.orgId}`,
        value: input.barcode,
      },
    ],
    status: 'available',
    type: {
      coding: [
        {
          system: 'http://snomed.info/sct',
          code: '119297000',
          display: input.sampleTypeCode || 'Blood specimen',
        },
      ],
      text: input.sampleTypeCode || 'Specimen',
    },
    subject: {
      reference: `Patient/${input.patientIhs}`,
    },
    request: input.serviceRequestIds.map((id) => ({
      reference: `ServiceRequest/${id}`,
    })),
    ...(input.collectedAt
      ? {
          collection: {
            collectedDateTime: input.collectedAt.toISOString(),
          },
        }
      : {}),
  };
}

export function buildObservationPayload(input: FhirObservationInput) {
  const numeric = Number(String(input.resultValue).replace(',', '.'));
  const isNumeric = Number.isFinite(numeric) && input.resultValue.trim() !== '';

  const interpretationMap: Record<string, { code: string; display: string }> = {
    HIGH: { code: 'H', display: 'High' },
    LOW: { code: 'L', display: 'Low' },
    CRITICAL: { code: 'HH', display: 'Critical high' },
    NORMAL: { code: 'N', display: 'Normal' },
    ABNORMAL: { code: 'A', display: 'Abnormal' },
  };

  const interp = input.flag ? interpretationMap[input.flag] : undefined;

  return {
    resourceType: 'Observation',
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/observation/${input.orgId}`,
        value: input.detailId,
      },
    ],
    status: 'final',
    category: [
      {
        coding: [
          {
            system:
              'http://terminology.hl7.org/CodeSystem/observation-category',
            code: 'laboratory',
            display: 'Laboratory',
          },
        ],
      },
    ],
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: input.loincCode,
          display: input.loincDisplay,
        },
      ],
    },
    subject: {
      reference: `Patient/${input.patientIhs}`,
    },
    encounter: {
      reference: `Encounter/${input.encounterId}`,
    },
    effectiveDateTime: input.effectiveAt.toISOString(),
    issued: new Date().toISOString(),
    basedOn: [{ reference: `ServiceRequest/${input.serviceRequestId}` }],
    ...(input.specimenId
      ? { specimen: { reference: `Specimen/${input.specimenId}` } }
      : {}),
    ...(input.practitionerIhs
      ? { performer: [{ reference: `Practitioner/${input.practitionerIhs}` }] }
      : {}),
    ...(isNumeric
      ? {
          valueQuantity: {
            value: numeric,
            unit: input.unit || input.ucumUnit || '',
            system: 'http://unitsofmeasure.org',
            code: input.ucumUnit || input.unit || '',
          },
        }
      : {
          valueString: input.resultValue,
        }),
    ...(interp
      ? {
          interpretation: [
            {
              coding: [
                {
                  system:
                    'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
                  code: interp.code,
                  display: interp.display,
                },
              ],
            },
          ],
        }
      : {}),
  };
}

export function buildDiagnosticReportPayload(
  input: FhirDiagnosticReportInput,
) {
  return {
    resourceType: 'DiagnosticReport',
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/diagnosticreport/${input.orgId}`,
        value: input.orderNumber,
      },
    ],
    status: 'final',
    category: [
      {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
            code: 'LAB',
            display: 'Laboratory',
          },
        ],
      },
    ],
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: '11502-2',
          display: 'Laboratory report',
        },
      ],
    },
    subject: {
      reference: `Patient/${input.patientIhs}`,
    },
    encounter: {
      reference: `Encounter/${input.encounterId}`,
    },
    effectiveDateTime: input.issuedAt.toISOString(),
    issued: input.issuedAt.toISOString(),
    basedOn: input.serviceRequestIds.map((id) => ({
      reference: `ServiceRequest/${id}`,
    })),
    specimen: input.specimenIds.map((id) => ({
      reference: `Specimen/${id}`,
    })),
    result: input.observationIds.map((id) => ({
      reference: `Observation/${id}`,
    })),
    ...(input.practitionerIhs
      ? { performer: [{ reference: `Practitioner/${input.practitionerIhs}` }] }
      : {}),
    ...(input.conclusion ? { conclusion: input.conclusion } : {}),
  };
}
