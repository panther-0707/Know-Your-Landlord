import { runCheck } from "@/lib/orchestrate";
import { parseContext } from "@/lib/advice";
import type { ProgressEvent } from "@/lib/schema";

export const dynamic = "force-dynamic";
// A check runs several searches plus a summary (about 10 to 25s). Allow up to 60s on Vercel.
export const maxDuration = 60;

/**
 * GET /api/check?q=<name>&address=<address>&stage=<stage>[&upfront=a,b][&rent=<n>][&deposit=<n>][&commute=<c>][&commuteTo=<postcode>]
 * Required: q, address, stage. Streams Server-Sent Events (ProgressEvent).
 */
export async function GET(request: Request) {
  const parsed = parseContext(new URL(request.url).searchParams);
  if (!parsed.ok) {
    return Response.json({ errors: parsed.errors }, { status: 400 });
  }

  const { subject, ctx } = parsed;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: ProgressEvent) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      try {
        await runCheck(subject, ctx, emit);
      } catch (err) {
        emit({ type: "error", message: err instanceof Error ? err.message : "Something went wrong" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
