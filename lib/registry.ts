// Loads the source registry and decides which sources run for a given request.
// Adding a source = add an entry to sources/<city>.json (+ a connector if it needs new code).
import london from "@/sources/london.json";
import type { Registry, RegistryEntry, RenterContext } from "./schema";
import { londonStatus } from "./advice";

export const REGISTRY = london as Registry;

export function enabledSources(registry: Registry = REGISTRY): RegistryEntry[] {
  return registry.sources.filter((s) => s.enabled && s.connector);
}

/** Business words: if none appear, a two- or three-word name is treated as a private individual. */
const BUSINESS =
  /\b(ltd|limited|llp|plc|lettings?|letting|estates?|properties|property|homes|housing|agents?|agency|management|group|holdings|investments?|rentals?|residential|partners|company|co|trust|association|council)\b/i;

export function looksLikeIndividual(name: string): boolean {
  if (BUSINESS.test(name)) return false;
  const words = name.trim().replace(/[.,]/g, " ").split(/\s+/).filter(Boolean);
  return words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-z'’-]+$/.test(w));
}

/** Web research on private individuals is off unless explicitly allowed. */
export function individualResearchAllowed(): boolean {
  return process.env.ALLOW_INDIVIDUAL_RESEARCH === "true";
}

/**
 * Cheap pre-check before running a source. Returns a reason when the source cannot apply,
 * which the report shows as "not checked" (not the same as "nothing found").
 */
export function skipReason(entry: RegistryEntry, subject: string, ctx: RenterContext): string | undefined {
  if (entry.coverage === "London" && londonStatus(ctx.address) === "outside") {
    return "Only covers London addresses";
  }
  if (entry.individual_research && looksLikeIndividual(subject) && !individualResearchAllowed()) {
    return "Web research on private individuals is off by default";
  }
  return undefined;
}
