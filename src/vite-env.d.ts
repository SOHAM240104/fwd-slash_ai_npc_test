/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FWDSLASH_BRAIN_URL?: string;
  /** If set, iframe uses this URL only (Toby/Blossom toggle hidden). */
  readonly VITE_FWDSLASH_CHAT_IFRAME_URL?: string;
  readonly VITE_FWDSLASH_IFRAME_TOBY_URL?: string;
  readonly VITE_FWDSLASH_IFRAME_BLOSSOM_URL?: string;
  readonly VITE_MAFIA_WS_URL?: string;
}
