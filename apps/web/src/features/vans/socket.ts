import { useEffect, useRef, useState } from "react";
import type { TrackClientMessage, TrackServerMessage } from "@pos/shared";

export type SocketState = "connecting" | "ready" | "closed";

/** Close codes from the server that mean "don't retry" (signed out, no permission, bad request). */
const FINAL = new Set([4400, 4401, 4403]);

/**
 * The live tracking socket (/api/vans/socket), same origin as the page so the session cookie
 * goes along. Reconnects with back-off until the component unmounts or the server refuses for good.
 * `send` only sends while the server has said "ready".
 */
export function useTrackingSocket(
  as: "map" | "driver",
  branchId: string | null,
  enabled: boolean,
  onMessage: (msg: TrackServerMessage) => void,
): { state: SocketState; refused: number | null; send(msg: TrackClientMessage): boolean } {
  const [state, setState] = useState<SocketState>("connecting");
  const [refused, setRefused] = useState<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const readyRef = useRef(false);
  const handler = useRef(onMessage);
  handler.current = onMessage;

  useEffect(() => {
    if (!enabled || !branchId) return;
    let stopped = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;

    const connect = () => {
      setState("connecting");
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}/api/vans/socket?as=${as}&branch=${encodeURIComponent(branchId)}`);
      wsRef.current = ws;
      readyRef.current = false;
      ws.onmessage = (e) => {
        let msg: TrackServerMessage;
        try {
          msg = JSON.parse(String(e.data)) as TrackServerMessage;
        } catch {
          return;
        }
        if (msg.t === "ready") {
          attempt = 0;
          readyRef.current = true;
          setState("ready");
        }
        handler.current(msg);
      };
      ws.onclose = (e) => {
        readyRef.current = false;
        if (wsRef.current === ws) wsRef.current = null;
        if (stopped) return;
        setState("closed");
        if (FINAL.has(e.code)) return setRefused(e.code);
        attempt++;
        retry = setTimeout(connect, Math.min(1000 * 2 ** Math.min(attempt, 4), 15_000));
      };
    };
    connect();
    // keeps proxies and phones from dropping an idle socket
    ping = setInterval(() => {
      if (readyRef.current) wsRef.current?.send(JSON.stringify({ t: "ping" } satisfies TrackClientMessage));
    }, 20_000);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(ping);
      wsRef.current?.close(1000);
      wsRef.current = null;
    };
  }, [as, branchId, enabled]);

  return {
    state,
    refused,
    send(msg) {
      if (!readyRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return false;
      wsRef.current.send(JSON.stringify(msg));
      return true;
    },
  };
}
