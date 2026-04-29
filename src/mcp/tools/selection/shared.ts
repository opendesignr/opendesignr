export interface SelectionItem {
  loc?: string | null;
  text?: string | null;
  tag?: string | null;
  rect?: { x: number; y: number; w: number; h: number } | null;
  styles?: Record<string, string> | null;
  saveHint?: { text?: string | null; loc?: string | null } | null;
  instanceKey?: string | number | null;
  instanceLoc?: string | null;
  callerLoc?: string | null;
  overrideInstance?: boolean | null;
}

export interface SelectionCache {
  ts: number;
  board: string | null;
  items: SelectionItem[];
}

export async function fetchSelection(serverUrl: string): Promise<SelectionCache> {
  const res = await fetch(`${serverUrl}/__opendesignr/selection`);
  if (!res.ok) throw new Error(`selection fetch failed: ${res.status}`);
  return (await res.json()) as SelectionCache;
}
