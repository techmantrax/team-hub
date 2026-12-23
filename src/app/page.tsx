import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { requireUser } from "@/server/auth/current-user";

export default function HomePage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl px-6 py-10">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Welcome />
        </Suspense>
      </main>
    </>
  );
}

async function Welcome() {
  const person = await requireUser();
  return (
    <section className="space-y-2">
      <h1 className="text-xl font-semibold">Hello, {person.name ?? person.login}</h1>
      <p className="text-sm text-zinc-600">
        You are signed in as <span className="font-medium">{person.role}</span>.
      </p>
      <p className="text-sm text-zinc-500">Projects and GitHub issues arrive in the next milestone.</p>
    </section>
  );
}
