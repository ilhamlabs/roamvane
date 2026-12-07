import { WsMessageSchema, type WsMessage } from "@/shared/types/game";

export type WsConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

interface WsClientOptions {
  roomId: string;
  sessionToken: string;
  reconnectToken: string | null;
  onMessage: (msg: WsMessage) => void;
  onStateChange: (state: WsConnectionState) => void;
}

export class RoomWebSocketClient {
  private ws: WebSocket | null = null;
  private seq = 0;
  private retryCount = 0;
  private closedByUser = false;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private opts: WsClientOptions;

  constructor(opts: WsClientOptions) {
    this.opts = opts;
  }

  connect(): void {
    this.closedByUser = false;
    this.openSocket(false);
  }

  updateReconnectToken(token: string): void {
    this.opts.reconnectToken = token;
  }

  private openSocket(isReconnect: boolean): void {
    this.opts.onStateChange(isReconnect ? "reconnecting" : "connecting");
    const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
    const query =
      isReconnect && this.opts.reconnectToken
        ? `reconnect_token=${encodeURIComponent(this.opts.reconnectToken)}`
        : `token=${encodeURIComponent(this.opts.sessionToken)}`;
    const url = `${scheme}//${window.location.host}/ws/v1/rooms/${this.opts.roomId}?${query}`;

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws || this.closedByUser) return;
      this.retryCount = 0;
      this.opts.onStateChange("connected");
      this.startHeartbeat();
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws || this.closedByUser) return;
      try {
        const raw: unknown = JSON.parse(String(event.data));
        const parsed = WsMessageSchema.safeParse(raw);
        if (parsed.success) {
          this.opts.onMessage(parsed.data);
        }
      } catch {
        // Ignore malformed server frame
      }
    };

    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.stopHeartbeat();
      if (this.closedByUser || event.code === 4001 || event.code === 4401 || event.code === 4404) {
        this.opts.onStateChange("disconnected");
        return;
      }
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  send(type: string, payload: Record<string, unknown> = {}, roundId: string | null = null): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.seq += 1;
    const msg = {
      v: 1,
      type,
      msg_id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${this.seq}`,
      room_id: this.opts.roomId,
      round_id: roundId,
      seq: this.seq,
      ts_ms: Date.now(),
      payload,
    };
    this.ws.send(JSON.stringify(msg));
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.send("PING", { client_ts_ms: Date.now() });
    }, 15_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.opts.onStateChange("reconnecting");
    const delayMs = Math.min(15_000, 500 * Math.pow(2, this.retryCount));
    this.retryCount += 1;
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.closedByUser) {
        this.openSocket(true);
      }
    }, delayMs);
  }

  disconnect(): void {
    this.closedByUser = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.opts.onStateChange("disconnected");
  }
}
