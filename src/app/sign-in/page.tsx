import type { Metadata } from "next";
import { SignInForm } from "@/components/SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="mx-auto max-w-sm px-5 pt-16">
      <h1 className="mb-8 text-3xl font-bold">Guitar Songs</h1>
      <SignInForm />
    </main>
  );
}
