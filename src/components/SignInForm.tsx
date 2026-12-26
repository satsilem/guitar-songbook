"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

// Posts to Better Auth's own endpoint, which is where its limits on wrong PINs apply.
export function SignInForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      if (response.ok) {
        router.replace("/songs");
        return;
      }
      const code = (await response.json().catch(() => null))?.code;
      if (code === "SIGN_IN_BLOCKED") setError("Too many wrong PINs. Signing in is blocked for up to an hour.");
      else if (response.status === 429) setError("Too many tries. Wait a minute and try again.");
      else if (response.status === 401) setError("Wrong email or PIN.");
      else setError("Sign-in failed. Try again.");
    } catch {
      setError("No connection. Try again.");
    }
    setBusy(false);
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-5">
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="field" id="email" name="email" type="email" autoComplete="username" spellCheck={false} enterKeyHint="next" required />
      </div>
      <div>
        <label className="label" htmlFor="password">6-digit PIN</label>
        <input className="field" id="password" name="password" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} title="6 digits" autoComplete="current-password" enterKeyHint="go" required />
      </div>
      <p role="alert" className="text-alert">{error}</p>
      <button className="button button-main w-full" disabled={busy}>
        {busy ? "Signing in" : "Sign in"}
      </button>
    </form>
  );
}
