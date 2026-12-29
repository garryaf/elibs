import { WhatsAppService } from '../whatsapp.service';

describe('WhatsAppService.getConfig (P0-03 key unification)', () => {
  const originalToken = process.env.FONNTE_TOKEN;

  afterEach(() => {
    if (originalToken === undefined) {
      delete process.env.FONNTE_TOKEN;
    } else {
      process.env.FONNTE_TOKEN = originalToken;
    }
  });

  it('reads canonical whatsapp.* keys saved by Settings UI and decrypts apiKey', async () => {
    delete process.env.FONNTE_TOKEN;
    const prisma = {
      systemSetting: {
        findMany: jest.fn().mockResolvedValue([
          { key: 'whatsapp.enabled', value: 'true' },
          { key: 'whatsapp.apiUrl', value: 'https://api.fonnte.com/send' },
          { key: 'whatsapp.apiKey', value: 'enc:secret-token' },
          { key: 'whatsapp.senderNumber', value: '628123456789' },
        ]),
      },
    } as any;
    const crypto = {
      isEncrypted: jest.fn((v: string) => v.startsWith('enc:')),
      decrypt: jest.fn((v: string) => v.replace('enc:', '')),
    } as any;

    const service = new WhatsAppService(prisma, crypto);
    const cfg = await service.getConfig();

    expect(cfg).toEqual({
      enabled: true,
      apiUrl: 'https://api.fonnte.com/send',
      apiKey: 'secret-token',
      sender: '628123456789',
    });
    expect(crypto.decrypt).toHaveBeenCalledWith('enc:secret-token');
  });

  it('falls back to legacy whatsapp_* underscore keys when dot keys are absent', async () => {
    delete process.env.FONNTE_TOKEN;
    const prisma = {
      systemSetting: {
        findMany: jest.fn().mockResolvedValue([
          { key: 'whatsapp_enabled', value: 'true' },
          { key: 'whatsapp_api_url', value: 'http://localhost:3003/api/sendText' },
          { key: 'whatsapp_api_key', value: 'legacy-key' },
          { key: 'whatsapp_sender', value: 'lab-session' },
        ]),
      },
    } as any;

    const service = new WhatsAppService(prisma);
    const cfg = await service.getConfig();

    expect(cfg).toEqual({
      enabled: true,
      apiUrl: 'http://localhost:3003/api/sendText',
      apiKey: 'legacy-key',
      sender: 'lab-session',
    });
  });

  it('prefers canonical whatsapp.* keys over legacy underscore keys', async () => {
    delete process.env.FONNTE_TOKEN;
    const prisma = {
      systemSetting: {
        findMany: jest.fn().mockResolvedValue([
          { key: 'whatsapp_api_key', value: 'old-key' },
          { key: 'whatsapp.apiKey', value: 'new-key' },
          { key: 'whatsapp_api_url', value: 'https://old.example/send' },
          { key: 'whatsapp.apiUrl', value: 'https://new.example/send' },
        ]),
      },
    } as any;

    const service = new WhatsAppService(prisma);
    const cfg = await service.getConfig();

    expect(cfg.apiKey).toBe('new-key');
    expect(cfg.apiUrl).toBe('https://new.example/send');
  });

  it('falls back to FONNTE_TOKEN env var when DB has no WhatsApp keys', async () => {
    process.env.FONNTE_TOKEN = 'env-token-123';
    const service = new WhatsAppService();
    const cfg = await service.getConfig();

    expect(cfg).toEqual({
      enabled: true,
      apiUrl: 'https://api.fonnte.com/send',
      apiKey: 'env-token-123',
      sender: '',
    });
  });
});
