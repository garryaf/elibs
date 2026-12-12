import { ConflictException } from '@nestjs/common';
import { PatientService } from '../patient.service';

describe('PatientService.addPatientInsurance (multi-insurance)', () => {
  const rows: any[] = [];
  const prisma: any = {
    patient: { findFirst: jest.fn().mockResolvedValue({ id: 'p1' }) },
    insurance: {
      findFirst: jest.fn().mockImplementation(({ where }: any) =>
        Promise.resolve({ id: where.id }),
      ),
    },
    patientInsurance: {
      findFirst: jest.fn().mockImplementation(({ where }: any) =>
        Promise.resolve(
          rows.find((r) => r.patientId === where.patientId && r.priority === where.priority) ?? null,
        ),
      ),
      findUnique: jest.fn().mockImplementation(({ where }: any) =>
        Promise.resolve(
          rows.find(
            (r) =>
              r.patientId === where.patientId_insuranceId.patientId &&
              r.insuranceId === where.patientId_insuranceId.insuranceId,
          ) ?? null,
        ),
      ),
      create: jest.fn().mockImplementation(({ data }: any) => {
        rows.push(data);
        return Promise.resolve(data);
      }),
    },
  };
  const service = new PatientService(prisma, {} as any, {} as any, {} as any, {} as any);

  it('stores 3 insurances with distinct priorities and rejects a duplicate priority', async () => {
    for (const [i, id] of ['i1', 'i2', 'i3'].entries()) {
      await service.addPatientInsurance('p1', { insuranceId: id, priority: i + 1 });
    }
    expect(rows.map((r) => r.priority)).toEqual([1, 2, 3]);
    await expect(
      service.addPatientInsurance('p1', { insuranceId: 'i4', priority: 1 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
