/**
 * Shared helpers for the responsive export feature (Phase A: scale-to-fit).
 *
 * Boardwright boards are authored at a fixed canvas size (e.g. 1440×900). The
 * default export faithfully reproduces that size in pixels; on a 375px phone
 * the user gets horizontal scroll. `--responsive=scale` wraps the output in a
 * `.bw-viewport > .bw-stage` pair and applies `transform: scale(...)` so the
 * whole design shrinks proportionally to fit the viewport width. Text, hit
 * targets, and images all scale together — this is a visual-shrink, not a
 * true responsive layout. (For per-breakpoint tweaks we have Phase B.)
 *
 * The shim is intentionally tiny:
 *   - 4 CSS rules on `.bw-viewport` / `.bw-stage`
 *   - a 6-line inline script that updates `--bw-scale` on resize
 *
 * HTML emitter calls `buildStageCss` + `buildStageScript` + wraps body.
 * Vite / Next emitters call `buildStageReactComponent` and wrap at the App /
 * page boundary instead (so the scaled subtree respects React state).
 */

export type ResponsiveMode = "off" | "scale" | "breakpoints";

export function isResponsiveMode(v: unknown): v is ResponsiveMode {
  return v === "off" || v === "scale" || v === "breakpoints";
}

export interface StageDims {
  width: number;
  height: number;
}

/**
 * CSS rules for the viewport/stage wrappers. Safe to concatenate into any
 * stylesheet — everything is scoped to `.bw-viewport` / `.bw-stage`, no
 * global resets. Callers are responsible for the surrounding `body`/`html`
 * reset and layout.
 */
export function buildStageCss(dims: StageDims): string {
  const { width, height } = dims;
  return `/* Boardwright responsive=scale wrapper */
:root { --bw-scale: 1; }
.bw-viewport {
  width: 100%;
  height: calc(${height}px * var(--bw-scale));
  overflow: hidden;
}
.bw-stage {
  width: ${width}px;
  height: ${height}px;
  transform-origin: top left;
  transform: scale(var(--bw-scale));
}
`;
}

/**
 * JS body (no surrounding <script> tag, no imports). Keeps `--bw-scale` in
 * sync with `window.innerWidth / boardWidth`, capped at 1 so the stage never
 * scales *up* beyond its authored size.
 */
export function buildStageScript(dims: StageDims): string {
  const { width } = dims;
  return `(function(){
  var W = ${width};
  function upd() {
    var s = Math.min(1, window.innerWidth / W);
    document.documentElement.style.setProperty('--bw-scale', String(s));
  }
  upd();
  window.addEventListener('resize', upd);
})();
`;
}

/**
 * Source for a `BoardwrightStage` React component. Renders its children
 * inside the same viewport/stage pair but using React state instead of a CSS
 * custom property, so the component can live inside a normal Vite/Next tree
 * without inline-script shenanigans.
 *
 * Pass `framework: "next"` to prepend `"use client"` — the component uses
 * useState/useEffect, which RSC can't execute.
 */
export function buildStageReactComponent(framework: "vite" | "next"): string {
  const pragma = framework === "next" ? `"use client";\n` : "";
  return `${pragma}import { useEffect, useState, type ReactNode } from "react";

interface Props {
  width: number;
  height: number;
  children: ReactNode;
}

export default function BoardwrightStage({ width, height, children }: Props) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const upd = (): void => {
      setScale(Math.min(1, window.innerWidth / width));
    };
    upd();
    window.addEventListener("resize", upd);
    return () => window.removeEventListener("resize", upd);
  }, [width]);
  // flex-center the stage and pivot the scale from "top center" so the
  // scaled content stays horizontally centered in the viewport on both
  // wider-than-authored (scale=1, pure layout center) and narrower-than-
  // authored (scale<1, visual center via pivot math) screens.
  return (
    <div
      style={{
        width: "100%",
        height: \`\${height * scale}px\`,
        overflow: "hidden",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: \`\${width}px\`,
          height: \`\${height}px\`,
          flexShrink: 0,
          transformOrigin: "top center",
          transform: \`scale(\${scale})\`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
`;
}
