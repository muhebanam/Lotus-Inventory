import nodemailer from 'nodemailer';
import { config } from '../config.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Email service used ONLY for password reset links (per spec Section 2).
 * In development without SMTP configured, logs the reset link to console.
 */
export function createEmailSender(): EmailSender {
  const hasSmtp = Boolean(config.smtp.host && config.smtp.user);

  if (!hasSmtp) {
    return {
      async send(message: EmailMessage) {
        if (process.env.NODE_ENV !== 'test') {
          console.info(`[EMAIL-DEV] To: ${message.to} | Subject: ${message.subject}\n${message.text}`);
        }
      },
    };
  }

  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
  });

  return {
    async send(message: EmailMessage) {
      await transporter.sendMail({
        from: config.smtp.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    },
  };
}
