import Image from "next/image";
import { cn } from "@/lib/utils";

export type AvatarPerson = { login: string; name?: string | null; avatarUrl?: string | null; githubId?: number };

/** A person's GitHub avatar, or their initials when there is none. */
export function UserAvatar({ person, size = 20, className }: { person: AvatarPerson; size?: number; className?: string }) {
  const label = person.name ? `${person.name} (${person.login})` : person.login;
  if (person.avatarUrl) {
    return (
      <Image
        src={person.avatarUrl}
        alt={label}
        title={label}
        width={size}
        height={size}
        className={cn("shrink-0 rounded-full bg-muted", className)}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-muted font-medium uppercase text-muted-foreground",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.42)) }}
    >
      {person.login.slice(0, 2)}
    </span>
  );
}

/** Overlapping avatars for an issue's assignees. */
export function AvatarStack({ people, size = 20 }: { people: AvatarPerson[]; size?: number }) {
  if (people.length === 0) return <span className="text-xs text-muted-foreground">Unassigned</span>;
  return (
    <span className="flex -space-x-1.5">
      {people.map((p) => (
        <UserAvatar key={p.githubId ?? p.login} person={p} size={size} className="ring-2 ring-background" />
      ))}
    </span>
  );
}
