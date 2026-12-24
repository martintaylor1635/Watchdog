/** Stands in for WebSocket so tests can push server messages. */
export class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  binaryType = 'blob';
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: ((close: { code: number }) => void) | null = null;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  close(): void {
    this.onclose?.({ code: 1000 });
  }

  /** Opens the socket and delivers a text message as JSON. */
  receiveJson(value: unknown): void {
    this.onopen?.();
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}
