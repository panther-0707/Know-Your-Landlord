import { diagnoseParallel } from "@/lib/parallel";

export const dynamic = "force-dynamic";

/** GET /api/health  ->  which Parallel request shapes work with this key, and why any fail. */
export async function GET() {
  const parallel = await diagnoseParallel();
  return Response.json({ sample_mode: process.env.USE_SAMPLE_DATA === "true", parallel }, { status: 200 });
}
