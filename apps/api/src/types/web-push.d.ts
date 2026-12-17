// web-push 4 ships no type definitions; this covers the parts the API uses.
declare module 'web-push' {
  export type PushSubscriptionKeys = { endpoint: string; keys: { p256dh: string; auth: string } };
  export type SendOptions = {
    TTL?: number;
    urgency?: 'very-low' | 'low' | 'normal' | 'high';
    topic?: string;
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
    timeout?: number;
  };
  export class WebPushError extends Error {
    statusCode: number;
    body: string;
    endpoint: string;
  }
  export function sendNotification(subscription: PushSubscriptionKeys, payload?: string | Buffer | null, options?: SendOptions): Promise<{ statusCode: number }>;
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
