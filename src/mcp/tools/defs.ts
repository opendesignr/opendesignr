import { ALL_EXPORT_FORMATS } from "../../export/options.js";
import { SELECTION_TOOL_DEFS } from "./selection.js";

export const MCP_TOOL_DEFS = [
      {
        name: "list_boards",
        description:
          "List all boards defined in boardwright.config.js. Returns each board's name, entry JSX path, and dimensions (width × height).",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "list_videos",
        description:
          "List all video compositions defined in boardwright.config.js. Returns each video's name, dimensions, duration (seconds), fps, entry JSX, and the full scene list (name, entry, start, end). Use this BEFORE editing a scene or calling export_video. To create/modify videos themselves, shell out to `boardwright video add <name>` / `video add-scene <video> <scene>` — those commands keep the config/entry/scenes dir triple-sync.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "export_video",
        description:
          "Export a video composition to MP4 (default), GIF, or PNG frame sequence. Runs the motion pipeline end-to-end: Playwright seeks window.__bwMotion frame-by-frame at the video's declared fps, ffmpeg stitches. Returns the output directory + per-artifact paths. For scaffolding or editing a video's scenes, use the CLI (`boardwright video add-scene ...`) — this tool only renders an already-built composition.",
        inputSchema: {
          type: "object",
          properties: {
            video: {
              type: "string",
              description: "Video name as declared in boardwright.config.js videos[] (e.g. 'nova-teaser').",
            },
            format: {
              type: "string",
              enum: ["frames", "gif", "mp4"],
              description: "Output format. Default 'mp4'.",
            },
            fps: {
              type: "number",
              description: "Encode frame rate override, 1-60. Defaults to the video's configured fps (or 30).",
            },
            out: {
              type: "string",
              description: "Output root directory (relative to project). Default 'out/export'.",
            },
          },
          required: ["video"],
        },
      },
      {
        name: "get_tokens",
        description:
          "Return the current design tokens (colors, spacing, radius, shadows, fonts) as a flat JSON object. Source: tokens/tokens.json flattened. Use this to discover what T.color.* / T.space.* values exist before editing JSX boards.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "watch_url",
        description:
          "Start (or return) the URL of the persistent dev server that the MCP session owns. The human user can open this URL in a browser to watch the canvas live while the agent edits and re-renders. The server hot-reloads on every JSX/token change.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "render_board",
        description:
          "Render a board to PNG with headless Chromium and return BOTH the image content (so you can see it) and the saved file path. Reuses a persistent dev server so the user can open its URL in a browser and watch. The URL is included in the text response.",
        inputSchema: {
          type: "object",
          properties: {
            board: {
              type: "string",
              description:
                "Board name as declared in boardwright.config.js (e.g. 'hello', 'og-card').",
            },
            scale: {
              type: "number",
              description:
                "Device scale factor. 1 = native pixels, 2 = retina. Default 1.",
              default: 1,
            },
          },
          required: ["board"],
        },
      },
      {
        name: "list_export_formats",
        description:
          "List the export formats boardwright can produce, with a one-line description of each. Use this to discover export options before calling export_board.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "export_board",
        description:
          "Export a board to one or more target formats. Returns the absolute path to each produced artifact (never raw content — files can be large). Formats: 'zip' = resumable project snapshot; 'agent' = ZIP + EXPORT.md + ir.json + render.png + auto-loading consumer skill for a third-party AI agent; 'html' = static HTML + CSS; 'react' = clean React (.tsx) + components + tokens; 'figma' = boardwright.figma.json payload + companion plugin template (or SVG if figmaMode='svg-fallback'); 'vite' = runnable Vite + React starter project; 'next' = runnable Next.js 15 App Router starter project; 'png'/'jpeg' = raster image at the board's authored pixel size; 'pdf' = single-page PDF; 'frames'/'gif'/'mp4' = animated motion outputs. Set allBoards: true to export every board in the project in one call.",
        inputSchema: {
          type: "object",
          properties: {
            board: {
              type: "string",
              description:
                "Board name as declared in boardwright.config.js (e.g. 'hello'). Omit when using allBoards.",
            },
            allBoards: {
              type: "boolean",
              description:
                "When true, export every board in the project. Mutually exclusive with `board`.",
            },
            formats: {
              type: "array",
              items: {
                type: "string",
                enum: ALL_EXPORT_FORMATS,
              },
              description:
                "Formats to emit. Any combination. Default: ['zip','agent'] if omitted.",
            },
            target: {
              type: "string",
              description:
                "Optional free-text hint propagated into the agent bundle's EXPORT.md (e.g. 'port to SwiftUI' or 'recreate in Next.js Tailwind').",
            },
            scale: {
              type: "number",
              description: "Render scale for embedded previews. 1 or 2. Default 1.",
              default: 1,
            },
            reactStyle: {
              type: "string",
              enum: ["css-modules", "tailwind", "styled", "inline"],
              description: "React emitter style. Default 'inline'.",
            },
            figmaMode: {
              type: "string",
              enum: ["plugin-json", "svg-fallback"],
              description: "Figma emitter mode. Default 'plugin-json'.",
            },
            responsive: {
              type: "string",
              enum: ["off", "scale", "breakpoints"],
              description:
                "Responsive wrapper. 'off' (default) preserves the board's authored pixel size. 'scale' wraps HTML/Vite/Next output in a transform: scale wrapper so the whole design shrinks proportionally on narrower viewports. 'breakpoints' captures the board at each entry in BoardConfig.breakpoints[] (manage via `boardwright breakpoint add`) and emits @media queries — real responsive behavior, but only as strong as the board's useBreakpoint() authoring. scale/breakpoints are ignored by zip/agent/figma.",
            },
            motionAt: {
              type: ["string", "number"],
              description:
                "Seek point for static captures: 'start', 'end', or milliseconds. Default 'end'.",
            },
            motionDuration: {
              type: "number",
              description:
                "Animated export duration in milliseconds. Default reads board motion duration or 1000.",
            },
            motionFps: {
              type: "number",
              description: "Animated export FPS, 1-60. Default 30.",
            },
          },
          required: ["board"],
        },
      },
      ...SELECTION_TOOL_DEFS,
] as const;
