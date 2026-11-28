"use client";

import { useEffect, useRef, useState } from "react";
import type { Commute, Stage, UpfrontPayment } from "@/lib/schema";
import { COMMUTE_OPTIONS, STAGE_OPTIONS, UPFRONT_OPTIONS, normalisePostcode } from "@/lib/options";

type FieldKey = "q" | "address" | "stage" | "rent" | "deposit" | "commuteTo";
type Errors = Partial<Record<FieldKey, string>>;

type StepId = "q" | "address" | "stage" | "upfront" | "money" | "commute";

const STEPS: { id: StepId; title: string; required: boolean }[] = [
  { id: "q", title: "Who are you renting from?", required: true },
  { id: "address", title: "Where is the property?", required: true },
  { id: "stage", title: "Where are you in the process?", required: true },
  { id: "upfront", title: "What have you been asked to pay?", required: false },
  { id: "money", title: "What are the rent and deposit?", required: false },
  { id: "commute", title: "How do you travel day to day?", required: false },
];

function moneyError(raw: string): string | undefined {
  if (raw.trim() === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) return "Enter an amount between £1 and £100,000.";
  return undefined;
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
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [stage, setStage] = useState<Stage | "">("");
  const [upfront, setUpfront] = useState<UpfrontPayment[]>([]);
  const [rent, setRent] = useState("");
  const [deposit, setDeposit] = useState("");
  const [commute, setCommute] = useState<Commute | "">("");
  const [commuteTo, setCommuteTo] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  // Move focus to the new question when the step changes (not on first load).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  function clearError(key: FieldKey) {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  function toggleUpfront(value: UpfrontPayment) {
    setUpfront((prev) => {
      if (value === "none") return prev.includes("none") ? [] : ["none"];
      const without = prev.filter((v) => v !== "none");
      return without.includes(value) ? without.filter((v) => v !== value) : [...without, value];
    });
  }

  function validate(id: StepId): Errors {
    const e: Errors = {};
    if (id === "q" && name.trim().length < 2) e.q = "Enter the landlord or agent name.";
    if (id === "address" && address.trim().length < 3)
      e.address = "Enter the property address or at least its postcode.";
    if (id === "stage" && !stage) e.stage = "Choose where you are in the process.";
    if (id === "money") {
      const r = moneyError(rent);
      if (r) e.rent = r;
      const d = moneyError(deposit);
      if (d) e.deposit = d;
    }
    if (id === "commute" && commuteTo.trim() && !normalisePostcode(commuteTo)) {
      e.commuteTo = "Enter a full postcode for where you travel to, e.g. EC2M 7PY.";
    }
    return e;
  }

  function focusFirstError(e: Errors) {
    const key = (["q", "address", "stage", "rent", "deposit", "commuteTo"] as const).find((k) => e[k]);
    if (key) formRef.current?.querySelector<HTMLElement>(`[data-field="${key}"]`)?.focus();
  }

  function isEmpty(id: StepId): boolean {
    if (id === "upfront") return upfront.length === 0;
    if (id === "money") return rent.trim() === "" && deposit.trim() === "";
    if (id === "commute") return commute === "" && commuteTo.trim() === "";
    return false;
  }

  function submitAll() {
    const params = new URLSearchParams({ q: name.trim(), address: address.trim(), stage });
    if (upfront.length > 0) params.set("upfront", upfront.join(","));
    if (rent.trim()) params.set("rent", rent.trim());
    if (deposit.trim()) params.set("deposit", deposit.trim());
    if (commute) params.set("commute", commute);
    const to = normalisePostcode(commuteTo);
    if (to) params.set("commuteTo", to);
    onSubmit(params);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    const stepErrors = validate(current.id);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) {
      focusFirstError(stepErrors);
      return;
    }

    if (!isLast) {
      setStep(step + 1);
      return;
    }

    // Final step: re-check every step in case an earlier answer was cleared.
    for (let i = 0; i < STEPS.length; i++) {
      const stepErr = validate(STEPS[i].id);
      if (Object.keys(stepErr).length > 0) {
        setErrors(stepErr);
        setStep(i);
        return;
      }
    }
    submitAll();
  }

  function goBack() {
    setErrors({});
    setStep(Math.max(0, step - 1));
  }

  const nextLabel = isLast
    ? loading
      ? "Checking..."
      : "Check this landlord"
    : !current.required && isEmpty(current.id)
      ? "Skip"
      : "Next";

  return (
    <form ref={formRef} className="form wizard" onSubmit={handleSubmit} noValidate>
      <div className="wizard-top">
        <div className="wizard-meta">
          <span>
            Step {step + 1} of {STEPS.length}
          </span>
          <span className={current.required ? "tag required" : "tag optional"}>
            {current.required ? "Required" : "Optional"}
          </span>
        </div>
        <div
          className="progress-bar"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={step + 1}
          aria-label="Form progress"
        >
          <div className="progress-fill" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </div>

      <div className="step" aria-live="polite">
        <h2 ref={headingRef} tabIndex={-1} className="step-title">
          {current.title}
        </h2>

        {current.id === "q" && (
          <div className="field">
            <label htmlFor="q" className="sr-only">
              Landlord or letting agent name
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
              autoFocus
              aria-invalid={!!errors.q}
              aria-describedby={errors.q ? "q-error" : "q-hint"}
            />
            <p className="hint" id="q-hint">
              The landlord or letting agent, as it appears on the listing, advert or contract.
            </p>
            <FieldError id="q-error" message={errors.q} />
          </div>
        )}

        {current.id === "address" && (
          <div className="field">
            <label htmlFor="address" className="sr-only">
              Property address or postcode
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
              An address or just a postcode. It tells us whether our London enforcement records apply.
            </p>
            <FieldError id="address-error" message={errors.address} />
          </div>
        )}

        {current.id === "stage" && (
          <fieldset className="field" aria-describedby={errors.stage ? "stage-error" : "stage-hint"}>
            <legend className="sr-only">Where are you in the process?</legend>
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
            <p className="hint" id="stage-hint">
              This changes the advice: what to do before you pay, or after.
            </p>
            <FieldError id="stage-error" message={errors.stage} />
          </fieldset>
        )}

        {current.id === "upfront" && (
          <fieldset className="field">
            <legend className="sr-only">What have you been asked to pay?</legend>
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
        )}

        {current.id === "money" && (
          <fieldset className="field">
            <legend className="sr-only">Rent and deposit</legend>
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
        )}

        {current.id === "commute" && (
          <fieldset className="field">
            <legend className="sr-only">How do you travel day to day?</legend>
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
            {commute && commute !== "car" && commute !== "remote" && (
              <div className="field" style={{ marginTop: 12 }}>
                <label htmlFor="commuteTo" className="sublabel">
                  Postcode of where you travel to (optional)
                </label>
                <input
                  id="commuteTo"
                  data-field="commuteTo"
                  type="text"
                  value={commuteTo}
                  onChange={(e) => {
                    setCommuteTo(e.target.value);
                    clearError("commuteTo");
                  }}
                  placeholder="e.g. EC2M 7PY"
                  autoComplete="postal-code"
                  aria-invalid={!!errors.commuteTo}
                  aria-describedby={errors.commuteTo ? "commuteTo-error" : "commuteTo-hint"}
                />
                <p className="hint" id="commuteTo-hint">
                  Work or study. We check the door-to-door time with Transport for London.
                </p>
                <FieldError id="commuteTo-error" message={errors.commuteTo} />
              </div>
            )}
            {(!commute || commute === "car" || commute === "remote") && (
              <p className="hint">
                {commute === "car"
                  ? "Ask about parking. Driving times with traffic are not checked yet."
                  : "Adds practical checks for how you live, such as transport links or parking."}
              </p>
            )}
          </fieldset>
        )}
      </div>

      <div className="wizard-actions">
        {step > 0 && (
          <button type="button" className="secondary" onClick={goBack} disabled={loading}>
            Back
          </button>
        )}
        <button type="submit" className="primary" disabled={loading}>
          {nextLabel}
        </button>
      </div>
    </form>
  );
}
