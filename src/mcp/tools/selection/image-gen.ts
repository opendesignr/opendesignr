import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export interface GenerateImageArgs {
  target?: { kind: "selection" } | { kind: "loc"; board: string; loc: string } | { kind: "text"; board: string; text: string };
  prompt: string;
  placement?: "background" | "content";
  width?: number;
  height?: number;
  seed?: number;
  steps?: 1 | 2 | 3 | 4;
  assetName?: string;
}

export async function toolGenerateImageForElement(
  serverUrl: string,
  args: GenerateImageArgs,
): Promise<CallToolResult> {
  if (!args.prompt || typeof args.prompt !== "string") {
    throw new Error("`prompt` is required");
  }
  const target = args.target ?? { kind: "selection" };
  const placement = args.placement ?? "background";

  const res = await fetch(`${serverUrl}/__boardwright/generate-image`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      target,
      prompt: args.prompt,
      placement,
      width: args.width,
      height: args.height,
      seed: args.seed,
      steps: args.steps,
      assetName: args.assetName,
    }),
  });

  const body = (await res.json()) as {
    ok?: boolean;
    reason?: string;
    asset?: { url: string; path: string; name: string; size: number; mime: string };
    files?: string[];
  };

  if (body.ok && body.asset) {
    return {
      content: [
        {
          type: "text",
          text: `Generated image saved as ${body.asset.name} (${body.asset.size} bytes) and applied to element (${placement}). Source updated: ${body.files?.join(", ")}.`,
        },
      ],
    };
  }

  return {
    content: [{ type: "text", text: `Image generation failed: ${body.reason ?? "unknown"}` }],
    isError: true,
  };
}
