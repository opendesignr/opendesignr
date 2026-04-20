export type NodeType =
  | "element"
  | "text"
  | "svg-element"
  | "iframe-placeholder"
  | "skipped";

export interface ScrapedNode {
  type: NodeType;
  tag?: string;
  attrs?: Record<string, string>;
  style?: Record<string, string>;
  text?: string;
  children?: ScrapedNode[];
  pseudoClass?: string;
  note?: string;
}

export interface PseudoRule {
  selector: string;
  body: string;
}

export interface ScrapedTree {
  root: ScrapedNode;
  pseudoRules: PseudoRule[];
  fontFaces: string[];
  keyframes: string[];
  assetUrls: string[];
  blockedStylesheets: string[];
  warnings: string[];
  stats: {
    nodes: number;
    dropped: number;
    depth: number;
    scrollHeight: number;
    scrollWidth: number;
  };
}

export interface ImportOptions {
  url: string;
  name?: string;
  width: number;
  height?: number;
  wait?: string;
  waitMs: number;
  userAgent?: string;
  force: boolean;
  assets: boolean;
  maxNodes: number;
  dismissPopups: boolean;
  cwd?: string;
}

export interface ImportResult {
  slug: string;
  entry: string;
  width: number;
  height: number;
  stats: ScrapedTree["stats"];
  assetCount: number;
  assetBytes: number;
  warnings: string[];
}
