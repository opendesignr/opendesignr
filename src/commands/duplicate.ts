import { runAdd } from "./add.js";

export interface DuplicateOptions {
  src: string;
  dst: string;
  width?: number;
  height?: number;
}

export async function runDuplicate(opts: DuplicateOptions): Promise<void> {
  await runAdd({
    name: opts.dst,
    from: opts.src,
    width: opts.width,
    height: opts.height,
  });
}
