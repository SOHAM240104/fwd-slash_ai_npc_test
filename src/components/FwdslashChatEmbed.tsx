import { useState } from "react";

/** Default Fwdslash web-chat embeds (override with env). */
const DEFAULT_TOBY =
  "https://chat.fwdslash.ai/iframe-bot/gr0p2ht0zkn72b6";
const DEFAULT_BLOSSOM =
  "https://chat.fwdslash.ai/iframe-bot/04z7phm9xsmgjxz";

type BotKey = "toby" | "blossom";

export default function FwdslashChatEmbed() {
  const [bot, setBot] = useState<BotKey>("blossom");

  const globalOverride = import.meta.env.VITE_FWDSLASH_CHAT_IFRAME_URL;
  const tobySrc =
    import.meta.env.VITE_FWDSLASH_IFRAME_TOBY_URL ?? DEFAULT_TOBY;
  const blossomSrc =
    import.meta.env.VITE_FWDSLASH_IFRAME_BLOSSOM_URL ?? DEFAULT_BLOSSOM;

  const src = globalOverride ?? (bot === "toby" ? tobySrc : blossomSrc);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!globalOverride && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/60 px-4 py-2 text-sm">
          <span className="text-slate-500">Bot:</span>
          <button
            type="button"
            className={`rounded px-3 py-1 ${bot === "blossom" ? "bg-pink-900/80" : "bg-slate-800"}`}
            onClick={() => setBot("blossom")}
          >
            Blossom
          </button>
          <button
            type="button"
            className={`rounded px-3 py-1 ${bot === "toby" ? "bg-sky-800" : "bg-slate-800"}`}
            onClick={() => setBot("toby")}
          >
            Toby
          </button>
        </div>
      )}
      {globalOverride && (
        <p className="shrink-0 border-b border-slate-800 bg-slate-900/40 px-4 py-2 text-xs text-slate-500">
          Using <code className="text-slate-400">VITE_FWDSLASH_CHAT_IFRAME_URL</code> — bot toggle
          disabled.
        </p>
      )}
      <iframe
        title={
          globalOverride
            ? "Fwdslash chat"
            : bot === "blossom"
              ? "Fwdslash — Blossom"
              : "Fwdslash — Toby"
        }
        key={src}
        src={src}
        className="h-[calc(100dvh-7rem)] w-full flex-1 border-0 bg-slate-950 sm:min-h-[28rem]"
        allow="clipboard-write"
      />
    </div>
  );
}
