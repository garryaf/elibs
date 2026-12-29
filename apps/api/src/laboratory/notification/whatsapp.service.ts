import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { NotConfiguredError } from './exceptions';

export interface WhatsAppConfig {
  enabled: boolean;
  apiUrl: string;
  apiKey: string;
  sender: string;
}

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly cryptoService?: CryptoService,
  ) {}

  private decryptValue(value: string): string {
    if (!value || !this.cryptoService?.isEncrypted(value)) return value;
    try {
      return this.cryptoService.decrypt(value);
    } catch {
      return value;
    }
  }

  async getConfig(): Promise<WhatsAppConfig> {
    let dbMap: Record<string, string> = {};
    if (this.prisma?.systemSetting) {
      const rows = await this.prisma.systemSetting.findMany({
        where: {
          key: {
            in: [
              // Canonical keys saved by Settings UI (ALLOWED_KEY_PREFIXES: 'whatsapp.')
              'whatsapp.enabled',
              'whatsapp.apiUrl',
              'whatsapp.apiKey',
              'whatsapp.senderNumber',
              // Legacy underscore keys kept as fallback for existing deployments
              'whatsapp_enabled',
              'whatsapp_api_url',
              'whatsapp_api_key',
              'whatsapp_sender',
              'whatsapp.api_key',
            ],
          },
        },
      });
      dbMap = Object.fromEntries(rows.map((r: { key: string; value: string }) => [r.key, r.value]));
    }

    const envToken = (process.env.FONNTE_TOKEN || '').trim();
    const rawApiKey =
      dbMap['whatsapp.apiKey'] ||
      dbMap['whatsapp.api_key'] ||
      dbMap['whatsapp_api_key'] ||
      envToken;
    const apiKey = this.decryptValue(rawApiKey).trim();
    const apiUrl = (
      dbMap['whatsapp.apiUrl'] ||
      dbMap['whatsapp_api_url'] ||
      'https://api.fonnte.com/send'
    ).trim();
    const sender = (
      dbMap['whatsapp.senderNumber'] ||
      dbMap['whatsapp_sender'] ||
      ''
    ).trim();
    const enabledRaw =
      dbMap['whatsapp.enabled'] ?? dbMap['whatsapp_enabled'];
    const enabled =
      enabledRaw !== undefined ? enabledRaw === 'true' : !!envToken;

    return { enabled, apiUrl, apiKey, sender };
  }

  /**
   * Validates if a phone number is valid for WhatsApp delivery.
   * Must start with "62" (Indonesian country code) or "08" (local format).
   */
  isValidPhone(phone: string | null | undefined): boolean {
    if (!phone) return false;
    return phone.startsWith('62') || phone.startsWith('08');
  }

  /**
   * WhatsApp message delivery with PDF attachment using Fonnte API.
   * @throws NotConfiguredError when FONNTE_TOKEN environment variable is not set
   */
  async send(
    phone: string,
    pdfBuffer: Buffer,
    orderNumber: string,
    customMessage?: string,
  ): Promise<void> {
    this.logger.log(
      `[WhatsApp] Sending report for order ${orderNumber} to ${phone} (PDF size: ${pdfBuffer.length} bytes)`,
    );

    const cfg = await this.getConfig();
    const isLocalWaha =
      cfg.apiUrl.includes('sendText') ||
      cfg.apiUrl.includes('waha') ||
      cfg.apiUrl.includes(':3003');

    if (!cfg.apiKey && !isLocalWaha) {
      throw new NotConfiguredError('WhatsApp', 'FONNTE_TOKEN / whatsapp_api_key');
    }

    const messageText =
      customMessage ||
      `Berikut adalah hasil laboratorium untuk order ${orderNumber}.`;

    try {
      if (isLocalWaha) {
        const cleanPhone = phone.replace(/\D/g, '').replace(/^0/, '62');
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (cfg.apiKey) headers['X-Api-Key'] = cfg.apiKey;

        const wahaUrl = cfg.apiUrl.endsWith('/sendText')
          ? cfg.apiUrl
          : `${cfg.apiUrl.replace(/\/+$/, '')}/api/sendText`;

        const response = await fetch(wahaUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            chatId: `${cleanPhone}@c.us`,
            text: messageText,
            session: cfg.sender || 'default',
          }),
        });
        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          throw new Error(`WAHA HTTP ${response.status}: ${errText}`);
        }
        this.logger.log(`[WhatsApp/WAHA] Successfully sent to ${cleanPhone}`);
        return;
      }

      // Fonnte or compatible multipart FormData gateway
      const blob = new Blob([new Uint8Array(pdfBuffer)], {
        type: 'application/pdf',
      });
      const formData = new FormData();
      formData.append('target', phone);
      formData.append('message', messageText);
      if (pdfBuffer.length > 0) {
        formData.append('file', blob, `Hasil_Lab_${orderNumber}.pdf`);
      }

      const response = await fetch(cfg.apiUrl || 'https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: cfg.apiKey,
        },
        body: formData,
      });

      const result = await response.json();

      if (!result.status) {
        throw new Error(result.reason || 'Failed to send WhatsApp message');
      }

      this.logger.log(`[WhatsApp] Successfully sent to ${phone}`);
    } catch (error: any) {
      this.logger.error(
        `[WhatsApp] Failed to send to ${phone}: ${error.message}`,
      );
      throw error;
    }
  }
}
