import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { App, cert, getApps, initializeApp, ServiceAccount } from 'firebase-admin/app';
import { getMessaging, Messaging, TokenMessage } from 'firebase-admin/messaging';

// FCM's hard limit on messages per call. Larger fleets are split across
// sequential calls.
const TOKEN_CHUNK_SIZE = 500;

// Give up rather than hold a dashboard request open indefinitely.
const REQUEST_TIMEOUT_MS = 10_000;

// Named, so this never collides with a default Firebase app some other part of
// the server might initialize later.
const FIREBASE_APP_NAME = 'treemapper-push';

// Must match DEFAULT_CHANNEL_ID in the mobile app (src/utils/pushNotifications.ts)
// and `messaging_android_notification_channel_id` in its firebase.json.
const ANDROID_CHANNEL_ID = 'default';

// Per-token errors that mean the install is gone or the token was never
// valid. Only these clear the stored token: anything else (quota, a server
// error, an APNs auth problem) says nothing about the device.
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

// A OneSignal id is a UUID. FCM tokens are long opaque strings and never take
// that shape.
const ONESIGNAL_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// True when a stored user_device push value can be sent to FCM. The column
// predates Firebase (see `fcmToken` in the schema), so a device that has not
// updated its app since then still holds its OneSignal id there. FCM answers
// such a value with `messaging/invalid-argument`, which is not a dead-token
// code, so without this check every send would report `push_rejected` and the
// old id would never be cleared. Those devices get the in-app message only.
export function isFcmToken(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.length > 0 && !ONESIGNAL_ID_PATTERN.test(value);
}

export interface PushMessage {
  title: string;
  message: string;
  priority?: 'normal' | 'high';
  // Delivered to the app as the notification's custom data payload.
  data?: Record<string, string>;
}

export interface PushTarget {
  token: string;
  // Added to the message's own data. `notificationUid` is what the app opens on
  // a tap, and it also makes a repeated send replace the first one on the
  // phone instead of showing twice.
  data?: Record<string, string>;
}

export interface PushResult {
  // False when no Firebase credentials are configured. Callers should report
  // this honestly rather than treating the send as a success.
  configured: boolean;
  // Tokens FCM accepted for delivery. This is not proof of arrival: the device
  // still has to be reachable.
  accepted: number;
  acceptedTokens: string[];
  // Tokens FCM reported as dead, usually because the app was uninstalled.
  invalidTokens: string[];
  // A stable code, never Firebase's own wording. The upstream detail goes to
  // the log instead: it is their internals, it changes without notice, and this
  // value travels all the way to a browser.
  error: PushErrorCode | null;
}

export type PushErrorCode =
  | 'push_not_configured'
  | 'push_rejected'
  | 'push_request_timeout'
  | 'push_request_failed';

class PushTimeoutError extends Error {
  constructor() {
    super('FCM request timed out');
    this.name = 'TimeoutError';
  }
}

// Sends push notifications through Firebase Cloud Messaging.
//
// Targeting is per FCM registration token, which the mobile app reports on
// each user_device row. A token belongs to one app install, which is exactly
// the granularity the device dashboard needs.
//
// Credentials come from FIREBASE_SERVICE_ACCOUNT: the service account JSON
// from the Firebase console, either as-is or base64-encoded (easier to paste
// into a single-line env var). Never log its contents.
//
// The credentials alone send nothing: PUSH_NOTIFICATIONS must also be "true".
// A copy of the live database holds the tokens of real phones, so a test server
// that happens to have the key must not be able to reach them.
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly messaging: Messaging | null;
  private warnedMissingConfig = false;

  constructor(private readonly configService: ConfigService) {
    this.messaging = this.initMessaging();
  }

  get isConfigured(): boolean {
    return this.messaging !== null;
  }

  private initMessaging(): Messaging | null {
    const raw = this.configService.get<string>('FIREBASE_SERVICE_ACCOUNT')?.trim();
    if (!raw) {
      return null;
    }
    if (this.configService.get<string>('PUSH_NOTIFICATIONS')?.trim() !== 'true') {
      this.logger.warn(
        'FIREBASE_SERVICE_ACCOUNT is set but PUSH_NOTIFICATIONS is not "true", so this server sends no push.',
      );
      return null;
    }

    let serviceAccount: ServiceAccount;
    try {
      const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
      serviceAccount = JSON.parse(json);
    } catch {
      // The value itself is a private key, so it never goes in the log.
      this.logger.error(
        'FIREBASE_SERVICE_ACCOUNT is set but is not valid JSON or base64 JSON. Push is disabled.',
      );
      return null;
    }

    try {
      const existing = getApps().find((a) => a.name === FIREBASE_APP_NAME);
      const app: App =
        existing ?? initializeApp({ credential: cert(serviceAccount) }, FIREBASE_APP_NAME);
      return getMessaging(app);
    } catch (error) {
      this.logger.error(
        `Could not initialise Firebase: ${error?.code || error?.name || 'unknown'}. Push is disabled.`,
      );
      return null;
    }
  }

  private emptyResult(configured: boolean, error: PushErrorCode | null = null): PushResult {
    return { configured, accepted: 0, acceptedTokens: [], invalidTokens: [], error };
  }

  // Sends one push to every given FCM token. Never throws: a failed send must
  // not roll back the in-app notification rows the caller already wrote.
  async sendToTokens(tokens: string[], message: PushMessage): Promise<PushResult> {
    return this.send(tokens.map((token) => ({ token })), message);
  }

  // The same message to every target, each with its own extra data.
  async send(targets: PushTarget[], message: PushMessage): Promise<PushResult> {
    if (!this.messaging) {
      // Logged once per process so a dev environment without keys stays quiet.
      if (!this.warnedMissingConfig) {
        this.logger.warn(
          'Push is not set up on this server. Notifications are recorded in-app only.',
        );
        this.warnedMissingConfig = true;
      }
      return this.emptyResult(false, 'push_not_configured');
    }

    const unique = [
      ...new Map(targets.filter((t) => isFcmToken(t.token)).map((t) => [t.token, t])).values(),
    ];
    if (unique.length === 0) {
      return this.emptyResult(true);
    }

    const result = this.emptyResult(true);

    for (let i = 0; i < unique.length; i += TOKEN_CHUNK_SIZE) {
      const chunk = unique.slice(i, i + TOKEN_CHUNK_SIZE);
      const chunkResult = await this.sendChunk(this.messaging, chunk, message);

      result.accepted += chunkResult.accepted;
      result.acceptedTokens.push(...chunkResult.acceptedTokens);
      result.invalidTokens.push(...chunkResult.invalidTokens);
      // Keep the first error so the caller has something specific to surface.
      if (chunkResult.error && !result.error) {
        result.error = chunkResult.error;
      }
    }

    return result;
  }

  private buildMessage(target: PushTarget, message: PushMessage): TokenMessage {
    const isHigh = message.priority === 'high';
    const data = { ...message.data, ...target.data };
    const uid = data.notificationUid;
    return {
      token: target.token,
      notification: { title: message.title, body: message.message },
      data,
      android: {
        // 'high' wakes a dozing phone; 'normal' may wait for its next window.
        priority: isHigh ? 'high' : 'normal',
        notification: { channelId: ANDROID_CHANNEL_ID, ...(uid ? { tag: uid } : {}) },
      },
      apns: {
        // Always 10: Apple only delays priority 5, it does not make an alert
        // less intrusive. iOS urgency is set through the interruption level.
        headers: { 'apns-priority': '10', ...(uid ? { 'apns-collapse-id': uid } : {}) },
        payload: {
          aps: {
            sound: 'default',
            'interruption-level': isHigh ? 'time-sensitive' : 'active',
          },
        },
      },
    };
  }

  private async sendChunk(
    messaging: Messaging,
    targets: PushTarget[],
    message: PushMessage,
  ): Promise<PushResult> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new PushTimeoutError()), REQUEST_TIMEOUT_MS);
      });
      const response = await Promise.race([
        messaging.sendEach(targets.map((target) => this.buildMessage(target, message))),
        timeout,
      ]);

      const acceptedTokens: string[] = [];
      const invalidTokens: string[] = [];
      const otherErrors = new Map<string, number>();

      response.responses.forEach((r, index) => {
        if (r.success) {
          acceptedTokens.push(targets[index].token);
          return;
        }
        const code = r.error?.code || 'unknown';
        if (DEAD_TOKEN_CODES.has(code)) {
          invalidTokens.push(targets[index].token);
        } else {
          otherErrors.set(code, (otherErrors.get(code) ?? 0) + 1);
        }
      });

      if (otherErrors.size > 0) {
        const detail = [...otherErrors].map(([code, n]) => `${code} x${n}`).join(', ');
        this.logger.error(`FCM rejected part of a send: ${detail}`);
      }

      return {
        configured: true,
        accepted: acceptedTokens.length,
        acceptedTokens,
        invalidTokens,
        // A dead token is routine cleanup, not a failed send. Only report an
        // error when something else went wrong.
        error: otherErrors.size > 0 ? 'push_rejected' : null,
      };
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError';
      this.logger.error(
        `Failed to reach FCM: ${error?.code || error?.message || error?.name || 'unknown'}`,
      );
      return this.emptyResult(true, timedOut ? 'push_request_timeout' : 'push_request_failed');
    } finally {
      clearTimeout(timer);
    }
  }
}
