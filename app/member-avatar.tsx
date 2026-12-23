"use client";

import { useState } from "react";
import { UserRound } from "lucide-react";

export function MemberAvatar({
  name,
  avatarUrl,
  label,
  size = 24,
}: {
  name?: string | null;
  avatarUrl?: string | null;
  label: string;
  size?: number;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const description = [label, name || "暂无记录"].join(" · ");
  const initials =
    name && !/^成员 [0-9a-f]{8}$/.test(name)
      ? Array.from(name.trim()).slice(0, 1).join("")
      : "";
  return (
    <span
      className="member-avatar"
      style={{ width: size, height: size }}
      title={description}
      role="img"
      aria-label={description}
    >
      {avatarUrl && failed !== avatarUrl ? (
        <img
          src={avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(avatarUrl)}
        />
      ) : (
        initials || (
          <UserRound aria-hidden="true" size={Math.round(size * 0.58)} />
        )
      )}
    </span>
  );
}
