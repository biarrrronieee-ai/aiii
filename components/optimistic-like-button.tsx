"use client";

import { useOptimistic } from "react";
import { Heart } from "lucide-react";
import { toggleProjectLike } from "@/app/actions";

export function OptimisticLikeButton({
  projectId,
  initialLiked,
  initialCount,
}: {
  projectId: string;
  initialLiked: boolean;
  initialCount: number;
}) {
  const [like, setLike] = useOptimistic(
    { liked: initialLiked, count: initialCount },
    (current, nextLiked: boolean) => ({
      liked: nextLiked,
      count: Math.max(0, current.count + (nextLiked ? 1 : -1)),
    }),
  );

  return (
    <form action={async (formData) => {
      setLike(!like.liked);
      await toggleProjectLike(formData);
    }}>
      <input type="hidden" name="project_id" value={projectId} />
      <button type="submit" className={`feed-action ${like.liked ? "active" : ""}`} aria-label={like.liked ? "Unlike project" : "Like project"}>
        <Heart size={16} fill={like.liked ? "currentColor" : "none"} /> {like.count}
      </button>
    </form>
  );
}
