import Image from "next/image";
import type { IssuePerson } from "@/server/issues/issues.service";

export function Avatar({ person, size = 20 }: { person: IssuePerson; size?: number }) {
  return person.avatarUrl ? (
    <Image src={person.avatarUrl} alt={person.login} title={person.login} width={size} height={size} className="rounded-full" />
  ) : (
    <span
      title={person.login}
      className="inline-flex items-center justify-center rounded-full bg-zinc-200 text-[10px] uppercase text-zinc-600"
      style={{ width: size, height: size }}
    >
      {person.login.slice(0, 2)}
    </span>
  );
}

export function AvatarRow({ people }: { people: IssuePerson[] }) {
  if (people.length === 0) return <span className="text-xs text-zinc-400">Unassigned</span>;
  return (
    <span className="flex -space-x-1">
      {people.map((p) => (
        <Avatar key={p.githubId} person={p} />
      ))}
    </span>
  );
}
