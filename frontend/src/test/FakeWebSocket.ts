/** Stands in for WebSocket so tests can push server messages. */
export class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  binaryType = 'blob';
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: ((close: { code: number }) => void) | null = null;

  private opened = false;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  close(): void {
    this.onclose?.({ code: 1000 });
  }

  open(): void {
    if (this.opened) return;
    this.opened = true;
    this.onopen?.();
  }

  /** Delivers a text message as JSON, on a socket that is open by then. */
  receiveJson(value: unknown): void {
    this.open();
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}
