import { diagnoseParallel } from "@/lib/parallel";

export const dynamic = "force-dynamic";
// A check runs several searches plus a summary (about 10 to 25s). Allow up to 60s on Vercel.
export const maxDuration = 60;

/** GET /api/health  ->  which Parallel request shapes work with this key, and why any fail. */
export async function GET() {
  const parallel = await diagnoseParallel();
  return Response.json({ sample_mode: process.env.USE_SAMPLE_DATA === "true", parallel }, { status: 200 });
}
