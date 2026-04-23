import sharp from "sharp";

const VISION_LONG_EDGE = 1568;
const VISION_JPEG_QUALITY = 82;

export interface OptimizedImage {
  data: Buffer;
  mimeType: "image/jpeg";
  width: number;
  height: number;
  origBytes: number;
  newBytes: number;
}

export async function optimizeForVision(pngPath: string): Promise<OptimizedImage> {
  const pipeline = sharp(pngPath, { failOn: "none" });
  const meta = await pipeline.metadata();
  const origBytes = meta.size ?? 0;

  const { data, info } = await pipeline
    .resize({
      width: VISION_LONG_EDGE,
      height: VISION_LONG_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: VISION_JPEG_QUALITY, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  return {
    data,
    mimeType: "image/jpeg",
    width: info.width,
    height: info.height,
    origBytes,
    newBytes: data.length,
  };
}
