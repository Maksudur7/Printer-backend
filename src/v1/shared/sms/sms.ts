/**
 * Text messages. Two ways, chosen by what is set in the environment:
 *  - ALPHA_SMS_API_KEY: Alpha SMS (Bangladesh), https://sms.bd/api
 *  - SMS_WEBHOOK_URL: any other sender, POST { phone, message }
 */
import { Logger } from '@nestjs/common';
import { envValue } from '../../modules/payments/gateways';

const logger = new Logger('SMS');
const ALPHA_URL = 'https://api.sms.net.bd/sendsms';

export const smsConfigured = () =>
  !!(envValue('ALPHA_SMS_API_KEY') || envValue('SMS_WEBHOOK_URL'));

/** Did the sender accept it? The reason for a refusal goes to the log. */
export async function sendSms(phone: string, message: string): Promise<boolean> {
  const signal = AbortSignal.timeout(10_000);
  try {
    const key = envValue('ALPHA_SMS_API_KEY');
    if (key) {
      const sender = envValue('ALPHA_SMS_SENDER_ID');
      const res = await fetch(ALPHA_URL, {
        method: 'POST',
        body: new URLSearchParams({
          api_key: key, msg: message, to: phone, ...(sender ? { sender_id: sender } : {}),
        }),
        signal,
      });
      const answer: any = await res.json().catch(() => ({}));
      if (res.ok && Number(answer.error) === 0) return true;
      logger.error(`Alpha SMS refused: ${answer.error ?? res.status} ${answer.msg ?? ''}`);
      return false;
    }
    const webhook = envValue('SMS_WEBHOOK_URL');
    if (!webhook) return false;
    const token = envValue('SMS_WEBHOOK_TOKEN');
    const res = await fetch(webhook, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ phone, message }),
      signal,
    });
    if (!res.ok) logger.error(`SMS webhook refused: ${res.status}`);
    return res.ok;
  } catch (err: any) {
    logger.error(`SMS not sent: ${err?.message ?? err}`);
    return false;
  }
}
