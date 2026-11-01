// Passive capture: reads the GraphQL responses X's own web client already
// received in a view, through the Chrome DevTools Protocol (webContents.debugger).
//
// It never sends a request. It only listens to Network events and asks for
// the body of a response that has already finished loading. Kotodama never
// calls X endpoints, from the page or from Node.

import { captureOperation } from './urls';

/** The part of Electron's WebContents that capture needs (a fake in tests). */
export interface CaptureTarget {
  isDestroyed(): boolean;
  debugger: {
    attach(protocolVersion?: string): void;
    detach(): void;
    isAttached(): boolean;
    sendCommand(method: string, params?: unknown): Promise<unknown>;
    on(event: 'message', listener: (event: unknown, method: string, params: unknown) => void): unknown;
    on(event: 'detach', listener: (event: unknown, reason: string) => void): unknown;
    removeListener(event: 'message', listener: (event: unknown, method: string, params: unknown) => void): unknown;
    removeListener(event: 'detach', listener: (event: unknown, reason: string) => void): unknown;
  };
}

export type CaptureHandler = (operation: string, json: unknown) => void;

/** Big timelines run to a few hundred KB; anything far past that is not a timeline. */
const MAX_BODY_BYTES = 24 * 1024 * 1024;
/** Requests waiting for their body, per view. X's client has a few dozen in flight at most. */
const MAX_PENDING = 256;
const RETRY_MS = [500, 1000, 2000, 5000, 10000, 30000];

type Params = Record<string, unknown> | undefined;

export class Capture {
  private readonly pending = new Map<string, string>();
  private stopped = false;
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly target: CaptureTarget,
    private readonly operations: ReadonlySet<string>,
    private readonly onJson: CaptureHandler,
  ) {
    target.debugger.on('message', this.onMessage);
    target.debugger.on('detach', this.onDetach);
    this.ensure();
  }

  /** Attach (or re-attach) and enable the Network domain. Safe to call often. */
  ensure(): void {
    if (this.stopped || this.target.isDestroyed()) return;
    const dbg = this.target.debugger;
    if (dbg.isAttached()) return;
    try {
      dbg.attach('1.3');
    } catch {
      // Another debugger (DevTools) holds the page for now.
      this.scheduleRetry();
      return;
    }
    this.retry = 0;
    // Large buffers, so a timeline's body is still there when loadingFinished arrives.
    void dbg
      .sendCommand('Network.enable', { maxTotalBufferSize: 100_000_000, maxResourceBufferSize: MAX_BODY_BYTES, maxPostDataSize: 0 })
      .catch(() => undefined);
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.pending.clear();
    const dbg = this.target.debugger;
    dbg.removeListener('message', this.onMessage);
    dbg.removeListener('detach', this.onDetach);
    try {
      if (!this.target.isDestroyed() && dbg.isAttached()) dbg.detach();
    } catch {
      // already gone
    }
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer || this.target.isDestroyed()) return;
    const delay = RETRY_MS[Math.min(this.retry, RETRY_MS.length - 1)];
    this.retry++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.ensure();
    }, delay);
  }

  private readonly onDetach = (_event: unknown, reason: string): void => {
    this.pending.clear();
    if (this.stopped || this.target.isDestroyed() || /target closed/i.test(reason)) return;
    // Detached (DevTools opened, a crash): attach again once the page lets us.
    this.scheduleRetry();
  };

  private readonly onMessage = (_event: unknown, method: string, params: unknown): void => {
    if (this.stopped) return;
    const p = params as Params;
    const requestId = typeof p?.requestId === 'string' ? p.requestId : undefined;
    if (!requestId) return;
    switch (method) {
      case 'Network.responseReceived': {
        const response = p?.response as Params;
        const url = typeof response?.url === 'string' ? response.url : '';
        const operation = captureOperation(url);
        if (!operation || !this.operations.has(operation) || response?.status !== 200) return;
        if (this.pending.size >= MAX_PENDING) {
          const oldest = this.pending.keys().next().value;
          if (oldest !== undefined) this.pending.delete(oldest);
        }
        this.pending.set(requestId, operation);
        return;
      }
      case 'Network.loadingFinished': {
        const operation = this.pending.get(requestId);
        if (!operation) return;
        this.pending.delete(requestId);
        const size = typeof p?.encodedDataLength === 'number' ? p.encodedDataLength : 0;
        if (size > MAX_BODY_BYTES) return;
        void this.readBody(requestId, operation);
        return;
      }
      case 'Network.loadingFailed':
        this.pending.delete(requestId);
        return;
      default:
        return;
    }
  };

  private async readBody(requestId: string, operation: string): Promise<void> {
    let json: unknown;
    try {
      const res = (await this.target.debugger.sendCommand('Network.getResponseBody', { requestId })) as Params;
      const body = typeof res?.body === 'string' ? res.body : '';
      const text = res?.base64Encoded === true ? Buffer.from(body, 'base64').toString('utf8') : body;
      if (!text || text.length > MAX_BODY_BYTES) return;
      json = JSON.parse(text);
    } catch {
      // The page navigated away, or the body was not JSON.
      return;
    }
    if (this.stopped) return;
    try {
      this.onJson(operation, json);
    } catch (error) {
      console.error('[x] capture handler failed:', error);
    }
  }
}
