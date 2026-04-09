import { useState } from "react";
import PacmanApp from "./PacmanApp";
import MafiaGame from "./mafia/MafiaGame";
import FwdslashChatEmbed from "./components/FwdslashChatEmbed";

type AppMode = "mafia" | "pacman" | "chat";

const App = () => {
  const [mode, setMode] = useState<AppMode>("mafia");

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <nav className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/80 px-4 py-2 text-sm">
        <span className="mr-2 text-slate-500">Mode:</span>
        <button
          type="button"
          className={`rounded px-3 py-1 ${mode === "mafia" ? "bg-violet-700" : "bg-slate-800"}`}
          onClick={() => setMode("mafia")}
        >
          Social deduction (multiplayer)
        </button>
        <button
          type="button"
          className={`rounded px-3 py-1 ${mode === "pacman" ? "bg-violet-700" : "bg-slate-800"}`}
          onClick={() => setMode("pacman")}
        >
          Pacman maze
        </button>
        <button
          type="button"
          className={`rounded px-3 py-1 ${mode === "chat" ? "bg-violet-700" : "bg-slate-800"}`}
          onClick={() => setMode("chat")}
        >
          Fwdslash chat
        </button>
      </nav>
      {mode === "chat" ? (
        <FwdslashChatEmbed />
      ) : mode === "mafia" ? (
        <MafiaGame />
      ) : (
        <PacmanApp />
      )}
    </div>
  );
};

export default App;
