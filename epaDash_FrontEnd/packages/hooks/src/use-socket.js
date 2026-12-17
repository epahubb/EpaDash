import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { APP_CONFIG } from "@epadash/config";

/**
 * Managed Socket.IO lifecycle hook (Section 15.2).
 * Connects only when `enabled` is true (e.g. authenticated session),
 * uses approved auth handshake, and disconnects cleanly on logout/unmount.
 */
export function useSocket({
  url = APP_CONFIG.SOCKET_URL,
  enabled = false,
  token = null,
  onReconnect,
} = {}) {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled || !url) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setConnected(false);
      return;
    }

    const socket = io(url, {
      autoConnect: true,
      withCredentials: true,
      transports: ["websocket", "polling"],
      auth: token ? { token } : undefined,
    });

    socketRef.current = socket;

    const handleConnect = () => setConnected(true);
    const handleDisconnect = () => setConnected(false);
    const handleReconnect = () => {
      setConnected(true);
      onReconnect?.();
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.io.on("reconnect", handleReconnect);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.io.off("reconnect", handleReconnect);
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [url, enabled, token, onReconnect]);

  return { socket: socketRef.current, connected };
}

