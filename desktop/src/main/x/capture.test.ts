import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Capture, type CaptureTarget } from './capture';

/** Stands in for webContents.debugger: records commands, serves bodies. */
class FakeDebugger extends EventEmitter {
  attached = false;
  failAttach = 0;
  commands: { method: string; params: unknown }[] = [];
  bodies = new Map<string, { body: string; base64Encoded: boolean }>();

  attach(): void {
    if (this.failAttach > 0) {
      this.failAttach--;
      throw new Error('Another debugger is already attached to this target');
    }
    this.attached = true;
  }

  detach(): void {
    this.attached = false;
  }

  isAttached(): boolean {
    return this.attached;
  }

  async sendCommand(method: string, params?: unknown): Promise<unknown> {
    this.commands.push({ method, params });
    if (method === 'Network.getResponseBody') {
      const body = this.bodies.get((params as { requestId: string }).requestId);
      if (!body) throw new Error('No resource with given identifier found');
      return body;
    }
    return {};
  }
}

function setup(operations = ['HomeTimeline', 'CreateTweet']) {
  const dbg = new FakeDebugger();
  const target: CaptureTarget & { destroyed: boolean } = { destroyed: false, isDestroyed: () => target.destroyed, debugger: dbg };
  const seen: { operation: string; json: unknown }[] = [];
  const capture = new Capture(target, new Set(operations), (operation, json) => seen.push({ operation, json }));
  const send = (method: string, params: unknown) => dbg.emit('message', {}, method, params);
  const respond = (requestId: string, url: string, status = 200) => send('Network.responseReceived', { requestId, response: { url, status } });
  const finish = (requestId: string, encodedDataLength = 1000) => send('Network.loadingFinished', { requestId, encodedDataLength });
  return { dbg, target, seen, capture, send, respond, finish };
}

const HOME = 'https://x.com/i/api/graphql/abc123/HomeTimeline?variables=%7B%7D';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
});

describe('Capture', () => {
  it('attaches and enables the Network domain with large buffers', () => {
    const { dbg } = setup();
    expect(dbg.attached).toBe(true);
    expect(dbg.commands[0].method).toBe('Network.enable');
    expect((dbg.commands[0].params as { maxResourceBufferSize: number }).maxResourceBufferSize).toBeGreaterThan(10_000_000);
  });

  it('reads the body of a finished GraphQL response it was asked for', async () => {
    const { dbg, seen, respond, finish } = setup();
    dbg.bodies.set('1', { body: '{"data":{"home":{}}}', base64Encoded: false });
    respond('1', HOME);
    finish('1');
    await flush();
    expect(seen).toEqual([{ operation: 'HomeTimeline', json: { data: { home: {} } } }]);
    expect(dbg.commands.map((c) => c.method)).toContain('Network.getResponseBody');
  });

  it('decodes base64 bodies', async () => {
    const { dbg, seen, respond, finish } = setup();
    dbg.bodies.set('2', { body: Buffer.from('{"ok":"\u00E9"}', 'utf8').toString('base64'), base64Encoded: true });
    respond('2', 'https://x.com/i/api/graphql/zz/CreateTweet');
    finish('2');
    await flush();
    expect(seen).toEqual([{ operation: 'CreateTweet', json: { ok: '\u00E9' } }]);
  });

  it('leaves alone what it was not asked for, failed responses and other requests', async () => {
    const { dbg, seen, respond, finish } = setup();
    dbg.bodies.set('3', { body: '{}', base64Encoded: false });
    dbg.bodies.set('4', { body: '{}', base64Encoded: false });
    dbg.bodies.set('5', { body: '{}', base64Encoded: false });
    respond('3', 'https://x.com/i/api/graphql/abc/SearchTimeline');
    respond('4', HOME, 429);
    respond('5', 'https://x.com/i/api/1.1/jot/client_event.json');
    finish('3');
    finish('4');
    finish('5');
    await flush();
    expect(seen).toEqual([]);
    expect(dbg.commands.some((c) => c.method === 'Network.getResponseBody')).toBe(false);
  });

  it('forgets requests that failed, and skips bodies that are too big or not JSON', async () => {
    const { dbg, seen, send, respond, finish } = setup();
    dbg.bodies.set('6', { body: '{}', base64Encoded: false });
    dbg.bodies.set('7', { body: '{}', base64Encoded: false });
    dbg.bodies.set('8', { body: '<html>rate limited</html>', base64Encoded: false });
    respond('6', HOME);
    send('Network.loadingFailed', { requestId: '6' });
    finish('6');
    respond('7', HOME);
    finish('7', 500_000_000);
    respond('8', HOME);
    finish('8');
    await flush();
    expect(seen).toEqual([]);
  });

  it('attaches again after a detach, but not when the page closed', () => {
    vi.useFakeTimers();
    const { dbg } = setup();
    dbg.attached = false;
    dbg.emit('detach', {}, 'canceled_by_user');
    vi.advanceTimersByTime(600);
    expect(dbg.attached).toBe(true);

    const other = setup();
    other.dbg.attached = false;
    other.dbg.emit('detach', {}, 'target closed');
    vi.advanceTimersByTime(60_000);
    expect(other.dbg.attached).toBe(false);
  });

  it('keeps trying while another debugger holds the page', () => {
    vi.useFakeTimers();
    const dbg = new FakeDebugger();
    dbg.failAttach = 2;
    const target: CaptureTarget = { isDestroyed: () => false, debugger: dbg };
    new Capture(target, new Set(['HomeTimeline']), () => undefined);
    expect(dbg.attached).toBe(false);
    vi.advanceTimersByTime(500);
    expect(dbg.attached).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(dbg.attached).toBe(true);
  });

  it('stops cleanly', async () => {
    const { dbg, seen, capture, respond, finish } = setup();
    dbg.bodies.set('9', { body: '{}', base64Encoded: false });
    capture.stop();
    expect(dbg.attached).toBe(false);
    expect(dbg.listenerCount('message')).toBe(0);
    expect(dbg.listenerCount('detach')).toBe(0);
    respond('9', HOME);
    finish('9');
    await flush();
    expect(seen).toEqual([]);
  });
});
