import { useCallback, useEffect, useRef, useState } from "react";

export type MafiaPlayer = {
  id: string;
  name: string;
  alive: boolean;
};

export type MafiaPublicPayload = {
  phase: string;
  roomCode: string;
  players: MafiaPlayer[];
  round: number;
  discussEndsAt: number;
  chat: { from: string; text: string; ts: number }[];
  winner: string | null;
  lastEliminated: {
    id: string;
    name: string;
    role: string;
    wasAI: boolean;
  } | null;
  votesReceived?: number;
  reveal?: { id: string; name: string; role: string; wasAI: boolean }[];
};

type YourRole = {
  role: "IMPOSTOR" | "CREWMATE";
  isAI: boolean;
};

const defaultWsUrl = () => {
  const u = import.meta.env.VITE_MAFIA_WS_URL;
  if (u) return u;
  const { protocol, hostname } = window.location;
  const wsProto = protocol === "https:" ? "wss:" : "ws:";
  return `${wsProto}//${hostname}:3456`;
};

export type UseMafiaSocketOptions = {
  /** If set, auto-join the shared LOCAL lobby once when the WebSocket opens (skips create/join UI). */
  autoJoinName?: string;
};

export function useMafiaSocket(options: UseMafiaSocketOptions = {}) {
  const { autoJoinName } = options;
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publicState, setPublicState] = useState<MafiaPublicPayload | null>(null);
  const [yourRole, setYourRole] = useState<YourRole | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [isHost, setIsHost] = useState(false);

  const connect = useCallback(() => {
    const cur = wsRef.current;
    if (cur?.readyState === WebSocket.OPEN) return;
    // Avoid a second socket while one is still handshaking — otherwise the first may fire
    // onopen (connected=true) while wsRef points at a newer socket that is still CONNECTING,
    // and send() fails with "Not connected."
    if (cur?.readyState === WebSocket.CONNECTING) return;
    // Fresh session (e.g. refresh): clear stale lobby/game UI until server sends new joined + state.
    setPublicState(null);
    setYourRole(null);
    setPlayerId(null);
    setRoomCode(null);
    setIsHost(false);
    const url = defaultWsUrl();
    const ws = new WebSocket(url);
    wsRef.current = ws;
    const isCurrent = () => wsRef.current === ws;
    // Register onmessage BEFORE onopen so the first server reply (joined + state) is never missed.
    ws.onmessage = (ev) => {
      if (!isCurrent()) return;
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type: string;
          payload?: MafiaPublicPayload;
          role?: YourRole["role"];
          isAI?: boolean;
          playerId?: string;
          roomCode?: string;
          isHost?: boolean;
          message?: string;
        };
        if (msg.type === "error") {
          setError(msg.message ?? "Unknown error");
          return;
        }
        if (msg.type === "joined") {
          setPlayerId(msg.playerId ?? null);
          setRoomCode(msg.roomCode ?? null);
          setIsHost(Boolean(msg.isHost));
          return;
        }
        if (msg.type === "host") {
          setIsHost(Boolean(msg.isHost));
          return;
        }
        if (msg.type === "yourRole" && msg.role) {
          setYourRole({ role: msg.role, isAI: Boolean(msg.isAI) });
          return;
        }
        if (msg.type === "state" && msg.payload) {
          setRoomCode((prev) => prev ?? msg.payload?.roomCode ?? null);
          setPublicState(msg.payload);
        }
      } catch {
        /* ignore */
      }
    };
    ws.onopen = () => {
      if (!isCurrent()) return;
      setConnected(true);
      setError(null);
      const n = autoJoinName?.trim();
      if (n) {
        ws.send(JSON.stringify({ type: "joinOrCreatePublicLobby", name: n }));
      }
    };
    ws.onclose = () => {
      // Stale close from a replaced socket must not clear wsRef / connected for the active socket.
      if (!isCurrent()) return;
      setConnected(false);
      wsRef.current = null;
      setPublicState(null);
      setYourRole(null);
      setPlayerId(null);
      setRoomCode(null);
      setIsHost(false);
    };
    ws.onerror = () => {
      if (!isCurrent()) return;
      // Some environments fire error during teardown; don't blame a live session.
      if (ws.readyState !== WebSocket.OPEN) {
        setError("WebSocket error — is the mafia server running?");
      }
    };
  }, [autoJoinName]);

  /** Drop stale transport errors once the socket is actually open (avoids "Connected" + red banner). */
  useEffect(() => {
    if (!connected) return;
    setError((prev) => {
      if (!prev) return null;
      if (prev === "Not connected.") return null;
      if (prev.startsWith("WebSocket error")) return null;
      return prev;
    });
  }, [connected]);

  useEffect(() => () => wsRef.current?.close(), []);

  const send = useCallback((obj: object) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("Not connected.");
      return;
    }
    ws.send(JSON.stringify(obj));
  }, []);

  const createRoom = useCallback(
    (name: string) => {
      send({ type: "createRoom", name });
    },
    [send],
  );

  /** First tab creates shared lobby; other tabs join same room (server: MAFIA_PUBLIC_ROOM, default LOCAL). */
  const joinOrCreatePublicLobby = useCallback(
    (name: string) => {
      send({ type: "joinOrCreatePublicLobby", name });
    },
    [send],
  );

  const joinRoom = useCallback(
    (code: string, name: string) => {
      send({ type: "joinRoom", code: code.toUpperCase(), name });
    },
    [send],
  );

  const startGame = useCallback(() => {
    send({ type: "startGame" });
  }, [send]);

  const sendChat = useCallback(
    (text: string) => {
      send({ type: "chat", text });
    },
    [send],
  );

  const vote = useCallback(
    (targetId: string | null) => {
      send({ type: "vote", targetId });
    },
    [send],
  );

  return {
    connected,
    error,
    setError,
    publicState,
    yourRole,
    playerId,
    roomCode,
    isHost,
    connect,
    createRoom,
    joinOrCreatePublicLobby,
    joinRoom,
    startGame,
    sendChat,
    vote,
  };
}
