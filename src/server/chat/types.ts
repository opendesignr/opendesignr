import type { Provider, ProviderId } from "../providers/index.js";
import type { HistoryStore } from "../history/store.js";

export interface ChatContext {
  cwd: string;
  provider?: Provider;
  getProvider?: () => Provider;
  setProviderId?: (id: ProviderId) => Promise<void> | void;
  providerLockedByCli?: boolean;
  getServerUrl: () => string;
  history?: HistoryStore;
}

export interface SelectedElement {
  board?: string;
  boardSize?: { w: number; h: number };
  tag?: string;
  id?: string | null;
  // Source-location stamp from bw-runtime: "boards/foo.jsx:LINE:COL". When
  // present, this is the *stable* identifier for the JSX — text can
  // duplicate on the canvas, loc can't. The main-turn prompt surfaces it
  // explicitly so the agent can jump straight to the right line.
  loc?: string | null;
  classes?: string[];
  text?: string;
  rect?: { x: number; y: number; w: number; h: number };
  styles?: Record<string, string>;
  html?: string;
}

export interface AttachedFile {
  name: string;
  path: string;
  url: string;
  mime: string;
  size: number;
}
