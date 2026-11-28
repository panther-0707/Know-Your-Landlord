// Shared by the form (client) and the API (server) so labels and valid values never drift apart.
import type { Commute, Stage, UpfrontPayment } from "./schema";

export const STAGE_OPTIONS: { value: Stage; label: string }[] = [
  { value: "browsing", label: "Just browsing" },
  { value: "viewing", label: "Viewing booked" },
  { value: "offer", label: "Offer made" },
  { value: "paid", label: "Already paid" },
  { value: "living", label: "Already living there" },
];

export const UPFRONT_OPTIONS: { value: UpfrontPayment; label: string }[] = [
  { value: "holding", label: "Holding deposit" },
  { value: "deposit", label: "Tenancy deposit" },
  { value: "rent_advance", label: "Rent in advance" },
  { value: "fees", label: "Admin or referencing fees" },
  { value: "personal_account", label: "Cash or a personal bank account" },
  { value: "none", label: "Nothing yet" },
];

export const COMMUTE_OPTIONS: { value: Commute; label: string }[] = [
  { value: "public_transport", label: "Public transport" },
  { value: "car", label: "Car" },
  { value: "bike", label: "Bike" },
  { value: "walk", label: "Walk" },
  { value: "remote", label: "Mostly work from home" },
];

export const STAGE_VALUES = STAGE_OPTIONS.map((o) => o.value);
export const UPFRONT_VALUES = UPFRONT_OPTIONS.map((o) => o.value);
export const COMMUTE_VALUES = COMMUTE_OPTIONS.map((o) => o.value);
