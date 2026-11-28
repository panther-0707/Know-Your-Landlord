"use client";

import { useRef, useState } from "react";
import type { Commute, Stage, UpfrontPayment } from "@/lib/schema";
import { COMMUTE_OPTIONS, STAGE_OPTIONS, UPFRONT_OPTIONS } from "@/lib/options";

type Errors = Partial<Record<"q" | "address" | "stage" | "rent" | "deposit", string>>;

function moneyError(raw: string): string | undefined {
  if (raw.trim() === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) return "Enter an amount between £1 and £100,000.";
  return undefined;
}

function Tag({ required }: { required: boolean }) {
  return <span className={required ? "tag required" : "tag optional"}>{required ? "Required" : "Optional"}</span>;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="field-error" id={id} role="alert">
      {message}
    </p>
  );
}

export function CheckForm({
  loading,
  onSubmit,
}: {
  loading: boolean;
  onSubmit: (params: URLSearchParams) => void;
}) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [stage, setStage] = useState<Stage | "">("");
  const [upfront, setUpfront] = useState<UpfrontPayment[]>([]);
  const [rent, setRent] = useState("");
  const [deposit, setDeposit] = useState("");
  const [commute, setCommute] = useState<Commute | "">("");
  const [errors, setErrors] = useState<Errors>({});
  const formRef = useRef<HTMLFormElement>(null);

  function clearError(key: keyof Errors) {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  function toggleUpfront(value: UpfrontPayment) {
    setUpfront((prev) => {
      if (value === "none") return prev.includes("none") ? [] : ["none"];
      const without = prev.filter((v) => v !== "none");
      return without.includes(value) ? without.filter((v) => v !== value) : [...without, value];
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (name.trim().length < 2) next.q = "Enter the landlord or agent name.";
    if (address.trim().length < 3) next.address = "Enter the property address or at least its postcode.";
    if (!stage) next.stage = "Choose where you are in the process.";
    const rentErr = moneyError(rent);
    if (rentErr) next.rent = rentErr;
    const depositErr = moneyError(deposit);
    if (depositErr) next.deposit = depositErr;

    setErrors(next);
    const firstInvalid = (["q", "address", "stage", "rent", "deposit"] as const).find((k) => next[k]);
    if (firstInvalid) {
      formRef.current?.querySelector<HTMLElement>(`[data-field="${firstInvalid}"]`)?.focus();
      return;
    }

    const params = new URLSearchParams({ q: name.trim(), address: address.trim(), stage });
    if (upfront.length > 0) params.set("upfront", upfront.join(","));
    if (rent.trim()) params.set("rent", rent.trim());
    if (deposit.trim()) params.set("deposit", deposit.trim());
    if (commute) params.set("commute", commute);
    onSubmit(params);
  }

  return (
    <form ref={formRef} className="form" onSubmit={handleSubmit} noValidate>
      <section className="group">
        <h2>Who are you renting from?</h2>
        <div className="field">
          <label htmlFor="q">
            Landlord or letting agent name <Tag required />
          </label>
          <input
            id="q"
            data-field="q"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clearError("q");
            }}
            placeholder="e.g. Smith & Co Lettings Ltd"
            autoComplete="off"
            aria-invalid={!!errors.q}
            aria-describedby={errors.q ? "q-error" : "q-hint"}
          />
          <p className="hint" id="q-hint">
            As it appears on the listing, advert or contract.
          </p>
          <FieldError id="q-error" message={errors.q} />
        </div>
      </section>

      <section className="group">
        <h2>About the property</h2>

        <div className="field">
          <label htmlFor="address">
            <span className="num">1</span> Property address or postcode <Tag required />
          </label>
          <input
            id="address"
            data-field="address"
            type="text"
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              clearError("address");
            }}
            placeholder="e.g. 12 Example Road, London E2 7AA"
            autoComplete="street-address"
            aria-invalid={!!errors.address}
            aria-describedby={errors.address ? "address-error" : "address-hint"}
          />
          <p className="hint" id="address-hint">
            Tells us whether our London enforcement records apply.
          </p>
          <FieldError id="address-error" message={errors.address} />
        </div>

        <fieldset className="field" aria-describedby={errors.stage ? "stage-error" : undefined}>
          <legend>
            <span className="num">2</span> Where are you in the process? <Tag required />
          </legend>
          <div className="chips" role="radiogroup">
            {STAGE_OPTIONS.map((o, i) => (
              <label className="chip" key={o.value}>
                <input
                  type="radio"
                  name="stage"
                  value={o.value}
                  data-field={i === 0 ? "stage" : undefined}
                  checked={stage === o.value}
                  onChange={() => {
                    setStage(o.value);
                    clearError("stage");
                  }}
                />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
          <p className="hint">Changes the advice: before you pay, or after.</p>
          <FieldError id="stage-error" message={errors.stage} />
        </fieldset>
      </section>

      <section className="group">
        <h2>
          Optional <span className="sub">These sharpen the advice, but you can skip them.</span>
        </h2>

        <fieldset className="field">
          <legend>
            <span className="num">3</span> What have you been asked to pay? <Tag required={false} />
          </legend>
          <div className="chips">
            {UPFRONT_OPTIONS.map((o) => (
              <label className="chip" key={o.value}>
                <input
                  type="checkbox"
                  checked={upfront.includes(o.value)}
                  onChange={() => toggleUpfront(o.value)}
                />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
          <p className="hint">Select all that apply. Some payments are capped or banned in England.</p>
        </fieldset>

        <fieldset className="field">
          <legend>
            <span className="num">4</span> Rent and deposit <Tag required={false} />
          </legend>
          <div className="pair">
            <div>
              <label htmlFor="rent" className="sublabel">
                Rent per month (£)
              </label>
              <input
                id="rent"
                data-field="rent"
                type="number"
                inputMode="decimal"
                min="1"
                value={rent}
                onChange={(e) => {
                  setRent(e.target.value);
                  clearError("rent");
                }}
                aria-invalid={!!errors.rent}
                aria-describedby={errors.rent ? "rent-error" : undefined}
              />
              <FieldError id="rent-error" message={errors.rent} />
            </div>
            <div>
              <label htmlFor="deposit" className="sublabel">
                Deposit asked for (£)
              </label>
              <input
                id="deposit"
                data-field="deposit"
                type="number"
                inputMode="decimal"
                min="1"
                value={deposit}
                onChange={(e) => {
                  setDeposit(e.target.value);
                  clearError("deposit");
                }}
                aria-invalid={!!errors.deposit}
                aria-describedby={errors.deposit ? "deposit-error" : undefined}
              />
              <FieldError id="deposit-error" message={errors.deposit} />
            </div>
          </div>
          <p className="hint">Enter both and we will check the deposit against the legal cap.</p>
        </fieldset>

        <fieldset className="field">
          <legend>
            <span className="num">5</span> How do you get around day to day? <Tag required={false} />
          </legend>
          <div className="chips" role="radiogroup">
            {COMMUTE_OPTIONS.map((o) => (
              <label className="chip" key={o.value}>
                <input
                  type="radio"
                  name="commute"
                  value={o.value}
                  checked={commute === o.value}
                  onChange={() => setCommute(o.value)}
                  onClick={() => commute === o.value && setCommute("")}
                />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
          <p className="hint">Adds practical checks for how you live, such as transport links or parking.</p>
        </fieldset>
      </section>

      <button type="submit" className="primary" disabled={loading}>
        {loading ? "Checking..." : "Check this landlord"}
      </button>
    </form>
  );
}
