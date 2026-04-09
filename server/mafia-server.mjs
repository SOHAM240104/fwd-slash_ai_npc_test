/**
 * Social deduction (Mafia-style) — solo lobby: 1 human + AI villagers Toby & Blossom (3 players).
 * Host: node server/mafia-server.mjs
 * Clients: set VITE_MAFIA_WS_URL=ws://YOUR_LAN_IP:3456
 */

import { WebSocketServer } from "ws";
import { randomBytes } from "node:crypto";
import {
  finalizeAiMessageBody,
  generateAiLine,
  recordHumanChat,
  setRoomHumanProfile,
} from "./mafia-brain.mjs";

const PORT = Number(process.env.MAFIA_PORT ?? 3456);

/** Discussion phase length (ms) before voting — default 3 minutes to argue out who is impostor. */
const DISCUSS_MS = Number(process.env.MAFIA_DISCUSS_MS) || 180_000;

/** Fixed code for multi-tab / same-machine testing (first connection creates, rest join). */
const PUBLIC_LOBBY_CODE = String(process.env.MAFIA_PUBLIC_ROOM ?? "LOCAL")
  .toUpperCase()
  .replace(/[^A-Z0-9]/g, "")
  .slice(0, 8) || "LOCAL";

/** @typedef {{ id: string, name: string, ws: import('ws') | null, isAI: boolean, role?: 'IMPOSTOR' | 'CREWMATE', alive: boolean }} Player */

/** @typedef {{ code: string, hostId: string, players: Map<string, Player>, phase: string, discussEndsAt: number, votes: Map<string, string | null>, chat: { from: string, text: string, ts: number }[], round: number, humanProfileKey?: string, winner?: 'CREW' | 'IMPOSTORS' | null, lastEliminated?: { id: string, name: string, role: string, wasAI: boolean } | null }} Room */

/** @type {Map<string, Room>} */
const rooms = new Map();

const randPick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const newCode = () => randomBytes(3).toString("hex").toUpperCase();

const broadcastRoom = (room, msg, exceptId = null) => {
  const data = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.id === exceptId || !p.ws || p.isAI) continue;
    try {
      p.ws.send(data);
    } catch {
      /* ignore */
    }
  }
};

const publicPlayers = (room) =>
  [...room.players.values()].map((p) => ({
    id: p.id,
    name: p.name,
    alive: p.alive,
  }));

const sendYou = (player, msg) => {
  if (player.isAI || !player.ws) return;
  player.ws.send(JSON.stringify(msg));
};

const checkWin = (room) => {
  const alive = [...room.players.values()].filter((p) => p.alive);
  const imp = alive.filter((p) => p.role === "IMPOSTOR").length;
  const crew = alive.filter((p) => p.role === "CREWMATE").length;
  if (imp === 0) return "CREW";
  if (imp >= crew) return "IMPOSTORS";
  return null;
};

/** Solo mode: exactly you + two village bots (3 players). */
const BOT_LINEUP = [
  { name: "Toby" },
  { name: "Blossom" },
];

const startGame = (room) => {
  /** Only **connected** humans count (stale lobby entries have ws: null after tab close). */
  const humans = [...room.players.values()].filter((p) => !p.isAI && p.ws);
  if (humans.length !== 1) {
    return "Need exactly 1 connected human (you). Close other tabs in this room or rejoin — then Toby and Blossom join as AI.";
  }

  for (const bot of BOT_LINEUP) {
    const aiId = `ai-${bot.name.toLowerCase()}-${randomBytes(4).toString("hex")}`;
    room.players.set(aiId, { id: aiId, name: bot.name, ws: null, isAI: true, alive: true });
  }

  const all = [...room.players.values()];
  const ids = all.map((p) => p.id);
  for (const p of all) {
    p.role = "CREWMATE";
    p.alive = true;
  }
  const impostor = randPick(ids);
  room.players.get(impostor).role = "IMPOSTOR";

  room.phase = "DISCUSS";
  room.round = 1;
  room.votes = new Map();
  room.chat = [];
  room.discussEndsAt = Date.now() + DISCUSS_MS;
  room.winner = null;
  room.lastEliminated = null;
  setRoomHumanProfile(room);

  for (const p of all) {
    sendYou(p, {
      type: "yourRole",
      role: p.role,
      isAI: p.isAI,
    });
  }

  broadcastRoom(room, {
    type: "state",
    payload: {
      phase: room.phase,
      roomCode: room.code,
      players: publicPlayers(room),
      round: room.round,
      discussEndsAt: room.discussEndsAt,
      chat: room.chat,
      winner: null,
      lastEliminated: null,
    },
  });

  scheduleDiscussEnd(room);
  return null;
};

/** @param {Room} room */
const scheduleDiscussEnd = (room) => {
  const delay = Math.max(0, room.discussEndsAt - Date.now());
  setTimeout(() => {
    const r = rooms.get(room.code);
    if (!r || r.phase !== "DISCUSS") return;
    r.phase = "VOTE";
    r.votes = new Map();
    broadcastRoom(r, {
      type: "state",
      payload: {
        phase: r.phase,
        roomCode: r.code,
        players: publicPlayers(r),
        round: r.round,
        discussEndsAt: r.discussEndsAt,
        chat: r.chat,
        winner: r.winner ?? null,
        lastEliminated: r.lastEliminated,
      },
    });
  }, delay + 50);
};

/** Prefer the other AI so Toby and Blossom argue back-and-forth; fall back to random. */
const pickNextAiForDebate = (room, ais) => {
  if (ais.length <= 1) return ais[0];
  const last = room.chat[room.chat.length - 1];
  if (last?.from === "Toby") {
    const b = ais.find((a) => a.name === "Blossom");
    if (b && Math.random() < 0.9) return b;
  }
  if (last?.from === "Blossom") {
    const t = ais.find((a) => a.name === "Toby");
    if (t && Math.random() < 0.9) return t;
  }
  const toby = ais.find((a) => a.name === "Toby");
  const blossom = ais.find((a) => a.name === "Blossom");
  if (toby && blossom) return Math.random() < 0.5 ? toby : blossom;
  return randPick(ais);
};

const runAIChat = (room) => {
  const code = room.code;
  const step = async () => {
    const r = rooms.get(code);
    if (!r || r.phase !== "DISCUSS") return;
    const ais = [...r.players.values()].filter((p) => p.isAI && p.alive);
    if (ais.length === 0) return;
    const ai = pickNextAiForDebate(r, ais);
    let text;
    try {
      text = await generateAiLine(r, ai);
    } catch {
      text = "…";
    }
    text = finalizeAiMessageBody(ai.name, text);
    r.chat.push({ from: ai.name, text, ts: Date.now() });
    broadcastRoom(r, {
      type: "state",
      payload: {
        phase: r.phase,
        roomCode: r.code,
        players: publicPlayers(r),
        round: r.round,
        discussEndsAt: r.discussEndsAt,
        chat: [...r.chat],
        winner: r.winner ?? null,
        lastEliminated: r.lastEliminated,
      },
    });
    setTimeout(() => void step(), 3500 + Math.random() * 3500);
  };
  setTimeout(() => void step(), 800 + Math.random() * 900);
};

const applyVotes = (room) => {
  const tally = new Map();
  for (const [, targetId] of room.votes) {
    if (!targetId) continue;
    tally.set(targetId, (tally.get(targetId) ?? 0) + 1);
  }
  let max = 0;
  let target = null;
  for (const [id, c] of tally) {
    if (c > max) {
      max = c;
      target = id;
    }
  }
  if (!target || max === 0) {
    room.phase = "DISCUSS";
    room.discussEndsAt = Date.now() + DISCUSS_MS;
    room.round += 1;
    broadcastRoom(room, {
      type: "state",
      payload: {
        phase: room.phase,
        roomCode: room.code,
        players: publicPlayers(room),
        round: room.round,
        discussEndsAt: room.discussEndsAt,
        chat: room.chat,
        winner: room.winner ?? null,
        lastEliminated: null,
      },
    });
    scheduleDiscussEnd(room);
    runAIChat(room);
    return;
  }

  const victim = room.players.get(target);
  if (!victim || !victim.alive) return;
  victim.alive = false;
  room.lastEliminated = {
    id: victim.id,
    name: victim.name,
    role: victim.role,
    wasAI: victim.isAI,
  };

  const w = checkWin(room);
  if (w) {
    room.phase = "ENDED";
    room.winner = w;
    broadcastRoom(room, {
      type: "state",
      payload: {
        phase: room.phase,
        roomCode: room.code,
        players: publicPlayers(room),
        round: room.round,
        discussEndsAt: room.discussEndsAt,
        chat: room.chat,
        winner: room.winner,
        lastEliminated: room.lastEliminated,
        reveal: [...room.players.values()].map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          wasAI: p.isAI,
        })),
      },
    });
    return;
  }

  room.phase = "DISCUSS";
  room.discussEndsAt = Date.now() + DISCUSS_MS;
  room.round += 1;
  broadcastRoom(room, {
    type: "state",
    payload: {
      phase: room.phase,
      roomCode: room.code,
      players: publicPlayers(room),
      round: room.round,
      discussEndsAt: room.discussEndsAt,
      chat: room.chat,
      winner: null,
      lastEliminated: room.lastEliminated,
    },
  });
  scheduleDiscussEnd(room);
  runAIChat(room);
};

/** Assign random targets for every AI that has not voted yet. */
const fillAiVotes = (room) => {
  if (room.phase !== "VOTE") return;
  const alive = [...room.players.values()].filter((p) => p.alive);
  for (const ai of alive.filter((p) => p.isAI)) {
    if (room.votes.has(ai.id)) continue;
    const others = alive.filter((p) => p.id !== ai.id);
    if (others.length === 0) continue;
    room.votes.set(ai.id, randPick(others).id);
  }
};

const maybeResolveVotes = (room) => {
  if (room.phase !== "VOTE") return;
  const alive = [...room.players.values()].filter((p) => p.alive);
  const humans = alive.filter((p) => !p.isAI);
  for (const p of humans) {
    if (!room.votes.has(p.id)) return;
  }
  fillAiVotes(room);
  for (const p of alive) {
    if (!room.votes.has(p.id)) return;
  }
  applyVotes(room);
};

const wss = new WebSocketServer({ port: PORT });

wss.on("connection", (ws) => {
  /** @type {string | null} */
  let playerId = null;
  /** @type {string | null} */
  let roomCode = null;

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (msg.type === "joinOrCreatePublicLobby") {
      const code = PUBLIC_LOBBY_CODE;
      if (playerId && roomCode) {
        const existing = rooms.get(roomCode);
        const self = existing?.players.get(playerId);
        if (existing && self && self.ws === ws) {
          ws.send(
            JSON.stringify({
              type: "joined",
              playerId,
              roomCode,
              isHost: existing.hostId === playerId,
            }),
          );
          broadcastRoom(existing, {
            type: "state",
            payload: {
              phase: existing.phase,
              roomCode: existing.code,
              players: publicPlayers(existing),
              round: existing.round,
              discussEndsAt: existing.discussEndsAt,
              chat: existing.chat,
              winner: existing.winner ?? null,
              lastEliminated: existing.lastEliminated,
            },
          });
          return;
        }
      }
      let room = rooms.get(code);
      if (room && room.phase !== "LOBBY") {
        ws.send(
          JSON.stringify({
            type: "error",
            message: `Lobby ${code} is in a game. Wait for it to end or restart the server.`,
          }),
        );
        return;
      }
      const displayName = String(msg.name ?? "Player");
      if (!room) {
        const id = randomBytes(8).toString("hex");
        room = {
          code,
          hostId: id,
          players: new Map([[id, { id, name: displayName, ws, isAI: false, alive: true }]]),
          phase: "LOBBY",
          discussEndsAt: 0,
          votes: new Map(),
          chat: [],
          round: 0,
        };
        rooms.set(code, room);
        playerId = id;
        roomCode = code;
        ws.send(JSON.stringify({ type: "joined", playerId: id, roomCode: code, isHost: true }));
        broadcastRoom(room, {
          type: "state",
          payload: {
            phase: room.phase,
            roomCode: code,
            players: publicPlayers(room),
            round: 0,
            discussEndsAt: 0,
            chat: [],
            winner: null,
            lastEliminated: null,
          },
        });
        return;
      }
      const id = randomBytes(8).toString("hex");
      room.players.set(id, { id, name: displayName, ws, isAI: false, alive: true });
      playerId = id;
      roomCode = code;
      ws.send(JSON.stringify({ type: "joined", playerId: id, roomCode: code, isHost: false }));
      broadcastRoom(room, {
        type: "state",
        payload: {
          phase: room.phase,
          roomCode: code,
          players: publicPlayers(room),
          round: 0,
          discussEndsAt: 0,
          chat: [],
          winner: null,
          lastEliminated: null,
        },
      });
      return;
    }

    if (msg.type === "createRoom") {
      const code = newCode();
      const id = randomBytes(8).toString("hex");
      const room = {
        code,
        hostId: id,
        players: new Map([
          [id, { id, name: String(msg.name ?? "Host"), ws, isAI: false, alive: true }],
        ]),
        phase: "LOBBY",
        discussEndsAt: 0,
        votes: new Map(),
        chat: [],
        round: 0,
      };
      rooms.set(code, room);
      playerId = id;
      roomCode = code;
      ws.send(JSON.stringify({ type: "joined", playerId: id, roomCode: code, isHost: true }));
      broadcastRoom(room, {
        type: "state",
        payload: {
          phase: room.phase,
          roomCode: code,
          players: publicPlayers(room),
          round: 0,
          discussEndsAt: 0,
          chat: [],
          winner: null,
          lastEliminated: null,
        },
      });
      return;
    }

    if (msg.type === "joinRoom") {
      const code = String(msg.code ?? "").toUpperCase();
      const room = rooms.get(code);
      if (!room || room.phase !== "LOBBY") {
        ws.send(JSON.stringify({ type: "error", message: "Room not available." }));
        return;
      }
      const id = randomBytes(8).toString("hex");
      room.players.set(id, { id, name: String(msg.name ?? "Player"), ws, isAI: false, alive: true });
      playerId = id;
      roomCode = code;
      ws.send(JSON.stringify({ type: "joined", playerId: id, roomCode: code, isHost: false }));
      broadcastRoom(room, {
        type: "state",
        payload: {
          phase: room.phase,
          roomCode: code,
          players: publicPlayers(room),
          round: 0,
          discussEndsAt: 0,
          chat: [],
          winner: null,
          lastEliminated: null,
        },
      });
      return;
    }

    if (!playerId || !roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player || player.isAI) return;

    if (msg.type === "startGame") {
      if (room.hostId !== playerId) {
        ws.send(JSON.stringify({ type: "error", message: "Only host can start." }));
        return;
      }
      const err = startGame(room);
      if (err) {
        ws.send(JSON.stringify({ type: "error", message: err }));
        return;
      }
      runAIChat(room);
      return;
    }

    if (msg.type === "chat" && room.phase === "DISCUSS") {
      const text = String(msg.text ?? "").slice(0, 280);
      if (!text.trim()) return;
      room.chat.push({ from: player.name, text, ts: Date.now() });
      void recordHumanChat(room.humanProfileKey ?? "player", text).catch(() => {});
      broadcastRoom(room, {
        type: "state",
        payload: {
          phase: room.phase,
          roomCode: room.code,
          players: publicPlayers(room),
          round: room.round,
          discussEndsAt: room.discussEndsAt,
          chat: room.chat,
          winner: room.winner ?? null,
          lastEliminated: room.lastEliminated,
        },
      });
      return;
    }

    if (msg.type === "vote" && room.phase === "VOTE") {
      const target = msg.targetId ? String(msg.targetId) : null;
      room.votes.set(playerId, target);
      broadcastRoom(room, {
        type: "state",
        payload: {
          phase: room.phase,
          roomCode: room.code,
          players: publicPlayers(room),
          round: room.round,
          discussEndsAt: room.discussEndsAt,
          chat: room.chat,
          winner: room.winner ?? null,
          lastEliminated: room.lastEliminated,
          votesReceived: room.votes.size,
        },
      });
      maybeResolveVotes(room);
      return;
    }
  });

  ws.on("close", () => {
    if (!playerId || !roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;
    const p = room.players.get(playerId);
    if (!p) return;

    if (room.phase === "LOBBY") {
      room.players.delete(playerId);
      if (room.players.size === 0) {
        rooms.delete(roomCode);
        return;
      }
      if (room.hostId === playerId) {
        const nextHost = [...room.players.values()].find((x) => !x.isAI && x.ws);
        room.hostId = nextHost ? nextHost.id : [...room.players.keys()][0];
      }
      broadcastRoom(room, {
        type: "state",
        payload: {
          phase: room.phase,
          roomCode: room.code,
          players: publicPlayers(room),
          round: 0,
          discussEndsAt: 0,
          chat: [],
          winner: null,
          lastEliminated: null,
        },
      });
      for (const pl of room.players.values()) {
        if (!pl.isAI && pl.ws) {
          sendYou(pl, { type: "host", isHost: pl.id === room.hostId });
        }
      }
      return;
    }

    // In-game: human refreshed or closed the tab — drop the room so the next connection gets a clean lobby.
    p.ws = null;
    const anyHumanLeft = [...room.players.values()].some((x) => !x.isAI && x.ws);
    if (!anyHumanLeft) {
      rooms.delete(roomCode);
    }
  });
});

console.log(`Mafia multiplayer server ws://0.0.0.0:${PORT}`);
