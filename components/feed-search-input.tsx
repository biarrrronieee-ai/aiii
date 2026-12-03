"use client";

import { useState } from "react";

export function FeedSearchInput({ defaultValue }: { defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);

  return (
    <span className="feed-search-input">
      <input
        name="q"
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={80}
        placeholder="Title or description"
      />
      {value && (
        <button type="button" onClick={() => setValue("")} aria-label="Clear search">
          ×
        </button>
      )}
    </span>
  );
}
