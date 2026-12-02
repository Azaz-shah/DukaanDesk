import { Injectable, Logger } from '@nestjs/common';

/**
 * Transactional email entry point.
 *
 * No provider is wired yet. Until SMTP_HOST (or an API provider such as Resend)
 * is configured, reset links are written to the server log so the flow can be
 * tested locally. Callers must never change their response based on delivery.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  async sendPasswordReset(email: string, token: string): Promise<void> {
    const webUrl = process.env.APP_WEB_URL ?? 'http://localhost:3000';
    const link = `${webUrl}/reset-password?token=${encodeURIComponent(token)}`;

    if (!process.env.SMTP_HOST) {
      this.logger.warn(`SMTP not configured - password reset link for ${email}: ${link}`);
      return;
    }

    // Provider integration is intentionally deferred: SMTP settings exist but no
    // transport is installed yet. The link is logged rather than silently dropped.
    this.logger.warn(`No email transport installed - password reset link for ${email}: ${link}`);
  }
}
