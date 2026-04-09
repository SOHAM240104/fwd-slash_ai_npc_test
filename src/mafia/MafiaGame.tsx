import { useEffect, useMemo, useState } from "react";
import { useMafiaSocket } from "./useMafiaSocket";

const MafiaGame = () => {
  const {
    connected,
    error,
    setError,
    publicState,
    yourRole,
    playerId,
    roomCode,
    isHost,
    connect,
    startGame,
    sendChat,
    vote,
  } = useMafiaSocket({ autoJoinName: "Player" });

  const [chatInput, setChatInput] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    connect();
  }, [connect]);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 500);
    return () => window.clearInterval(id);
  }, []);

  const alivePlayers = useMemo(
    () => publicState?.players.filter((p) => p.alive) ?? [],
    [publicState],
  );

  const discussLeftSec = useMemo(() => {
    if (!publicState?.discussEndsAt) return 0;
    return Math.max(0, (publicState.discussEndsAt - Date.now()) / 1000);
  }, [publicState?.discussEndsAt, tick]);

  return (
    <div className="min-h-screen bg-slate-950 p-4 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="space-y-1 border-b border-slate-800 pb-4">
          <h1 className="text-xl font-semibold">Town vs Impostor (multiplayer)</h1>
          <p className="text-sm text-slate-400">
            <strong>3 players:</strong> you — plus <strong>Toby</strong> and <strong>Blossom</strong> as AI. One of the
            three is the impostor. Crew wins by voting them out. Host runs{" "}
            <code className="text-slate-300">npm run mafia-server</code> on port{" "}
            <code className="text-slate-300">3456</code>.
          </p>
          <p className="text-xs text-slate-500">
            WebSocket: {import.meta.env.VITE_MAFIA_WS_URL ?? "default ws://this-host:3456"}
          </p>
          <p className={`text-xs ${connected ? "text-emerald-400" : "text-amber-400"}`}>
            {connected ? "Connected to game server" : "Connecting…"}
          </p>
          {error && (
            <div className="rounded bg-red-900/50 px-3 py-2 text-sm text-red-200">
              {error}
              <button type="button" className="ml-2 underline" onClick={() => setError(null)}>
                Dismiss
              </button>
            </div>
          )}
        </header>

        {connected && !roomCode && (
          <p className="rounded-lg border border-slate-800 bg-slate-900/50 px-4 py-3 text-sm text-slate-400">
            Joining lobby…
          </p>
        )}

        {!connected && (
          <p className="rounded-lg border border-slate-800 bg-slate-900/50 px-4 py-3 text-sm text-slate-500">
            Connect to <code className="text-slate-400">npm run mafia-server</code> (port 3456) first.
          </p>
        )}

        {roomCode && (
          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                Room <span className="font-mono text-amber-300">{roomCode}</span>{" "}
                {isHost && <span className="text-xs text-slate-500">(you are host)</span>}
              </div>
              {yourRole && publicState?.phase !== "LOBBY" && (
                <div className="rounded bg-black/40 px-3 py-1 text-sm">
                  You are:{" "}
                  <strong>{yourRole.role === "IMPOSTOR" ? "Impostor" : "Crewmate"}</strong>
                  {yourRole.isAI && <span className="text-slate-500"> (you are the AI)</span>}
                </div>
              )}
            </div>

            {publicState?.phase === "LOBBY" && (
              <>
                <p className="text-sm text-slate-400">
                  Need <strong>exactly you</strong> in the lobby (one human). Host starts — server adds{" "}
                  <strong>Toby</strong> and <strong>Blossom</strong> as AI (three players total).
                </p>
                <ul className="list-inside list-disc text-sm text-slate-300">
                  {publicState.players.map((p) => (
                    <li key={p.id}>
                      {p.name} {p.id === playerId ? "(you)" : ""}
                    </li>
                  ))}
                </ul>
                {isHost && (
                  <button
                    type="button"
                    className="rounded bg-violet-600 px-4 py-2 text-sm font-medium"
                    onClick={() => startGame()}
                  >
                    Start game
                  </button>
                )}
              </>
            )}

            {publicState?.phase === "DISCUSS" && (
              <div className="space-y-2">
                <div className="text-sm text-slate-400">
                  Discussion — {discussLeftSec.toFixed(0)}s left (3 minutes total to argue who the impostor is, then
                  voting)
                </div>
                <div className="max-h-72 space-y-1 overflow-y-auto rounded border border-slate-800 p-2 text-sm">
                  {publicState.chat.length === 0 && (
                    <p className="text-slate-500">No messages yet. Say something suspicious.</p>
                  )}
                  {publicState.chat.map((c, i) => (
                    <p key={`${c.ts}-${i}`}>
                      <span className="text-slate-500">{c.from}:</span> {c.text}
                    </p>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2"
                    placeholder="Type a message…"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        sendChat(chatInput);
                        setChatInput("");
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="rounded bg-slate-700 px-3 py-2 text-sm"
                    onClick={() => {
                      sendChat(chatInput);
                      setChatInput("");
                    }}
                  >
                    Send
                  </button>
                </div>
              </div>
            )}

            {publicState?.phase === "VOTE" && (
              <div className="space-y-2">
                <p className="text-sm text-slate-400">Vote someone out (or skip).</p>
                <div className="flex flex-wrap gap-2">
                  {alivePlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="rounded bg-rose-800/80 px-3 py-2 text-sm disabled:opacity-40"
                      disabled={p.id === playerId}
                      onClick={() => vote(p.id)}
                    >
                      Vote {p.name}
                    </button>
                  ))}
                  <button type="button" className="rounded bg-slate-700 px-3 py-2 text-sm" onClick={() => vote(null)}>
                    Skip
                  </button>
                </div>
                {publicState.votesReceived !== undefined && (
                  <p className="text-xs text-slate-500">Votes in: {publicState.votesReceived}</p>
                )}
              </div>
            )}

            {publicState?.lastEliminated && publicState.phase !== "ENDED" && (
              <div className="rounded border border-amber-800/50 bg-amber-950/30 px-3 py-2 text-sm">
                Eliminated: <strong>{publicState.lastEliminated.name}</strong> — role was{" "}
                <strong>{publicState.lastEliminated.role}</strong>
                {publicState.lastEliminated.wasAI ? " (was the AI)" : ""}
              </div>
            )}

            {publicState?.phase === "ENDED" && publicState.winner && (
              <div className="space-y-2 rounded border border-slate-600 bg-slate-900 p-4">
                <p className="text-lg font-semibold">
                  {publicState.winner === "CREW" ? "Crew wins" : "Impostors win"}
                </p>
                {publicState.reveal && (
                  <ul className="text-sm text-slate-300">
                    {publicState.reveal.map((r) => (
                      <li key={r.id}>
                        {r.name}: {r.role}
                        {r.wasAI ? " — AI" : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MafiaGame;
