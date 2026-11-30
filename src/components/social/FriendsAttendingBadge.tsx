"use client";

import { OptimizedImage } from "@/components/ui/OptimizedImage";
import type { FriendAttendingSummary } from "@/types/social";

interface FriendsAttendingBadgeProps {
  friends?: FriendAttendingSummary[];
  compact?: boolean;
  className?: string;
}

function getFriendDisplayName(friend: FriendAttendingSummary): string {
  const display = friend.display_name?.trim();
  if (display) {
    return display.split(/\s+/)[0] || display;
  }
  if (friend.username?.trim()) {
    return `@${friend.username.trim()}`;
  }
  return "A connection";
}

function formatFriendsLabel(friends: FriendAttendingSummary[]): string {
  if (friends.length === 0) return "";
  if (friends.length === 1) {
    return `${getFriendDisplayName(friends[0])} is attending`;
  }
  if (friends.length === 2) {
    return `${getFriendDisplayName(friends[0])} & ${getFriendDisplayName(
      friends[1]
    )} are attending`;
  }
  const remaining = friends.length - 1;
  return `${getFriendDisplayName(friends[0])} & ${remaining} connections attending`;
}

export function FriendsAttendingBadge({
  friends = [],
  compact = false,
  className = "",
}: FriendsAttendingBadgeProps) {
  if (friends.length === 0) {
    return null;
  }

  const deduped: FriendAttendingSummary[] = [];
  const seenIds = new Set<string>();
  for (const friend of friends) {
    if (!friend.user_id || seenIds.has(friend.user_id)) continue;
    seenIds.add(friend.user_id);
    deduped.push(friend);
  }

  if (deduped.length === 0) {
    return null;
  }

  const visible = deduped.slice(0, 3);
  const label = formatFriendsLabel(deduped);

  return (
    <div
      className={`inline-flex max-w-full items-center rounded-full border border-violet-200/80 bg-violet-50/90 text-violet-900 ${
        compact ? "gap-1.5 px-2 py-0.5 text-[10px]" : "gap-2 px-3 py-1 text-xs"
      } ${className}`.trim()}
    >
      <div className={`flex shrink-0 ${compact ? "-space-x-1" : "-space-x-1.5"}`}>
        {visible.map((friend) => {
          const name =
            friend.display_name?.trim() ||
            friend.username?.trim() ||
            "Connection";
          return (
            <span
              key={friend.user_id}
              title={name}
              className={`flex items-center justify-center overflow-hidden rounded-full border border-white bg-violet-200 font-semibold text-violet-800 ${
                compact ? "h-4 w-4 text-[8px]" : "h-5 w-5 text-[9px]"
              }`}
            >
              {friend.avatar_url ? (
                <OptimizedImage
                  src={friend.avatar_url}
                  alt=""
                  width={20}
                  height={20}
                  sizes="20px"
                  className="h-full w-full object-cover"
                />
              ) : (
                name.charAt(0).toUpperCase()
              )}
            </span>
          );
        })}
      </div>

      <span className="truncate font-medium">{label}</span>
    </div>
  );
}
