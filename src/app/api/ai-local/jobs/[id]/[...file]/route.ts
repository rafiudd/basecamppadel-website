import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { resolveJobMedia } from "@/lib/server/aiLocalJobs";
import { studioDisabled } from "../../../guard";

/**
 * GET /api/ai-local/jobs/[id]/<file> — serves a job's videos and images (media/…, raw/frame.jpg,
 * calibration_preview.jpg). Supports Range requests, so seeking in the match video works.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; file: string[] }> }) {
  const off = await studioDisabled();
  if (off) return off;
  const { id, file } = await ctx.params;
  const media = await resolveJobMedia(id, file);
  if (!media) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { size } = await stat(media.file);
  const headers: Record<string, string> = {
    "Content-Type": media.type,
    "Accept-Ranges": "bytes",
    // Files are rewritten when a step reruns; the UI adds ?v=<version> for images.
    "Cache-Control": "no-store",
  };

  const range = req.headers.get("range");
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      return new NextResponse(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
    }
    const stream = Readable.toWeb(createReadStream(media.file, { start, end })) as ReadableStream;
    return new NextResponse(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }

  const stream = Readable.toWeb(createReadStream(media.file)) as ReadableStream;
  return new NextResponse(stream, { headers: { ...headers, "Content-Length": String(size) } });
}
