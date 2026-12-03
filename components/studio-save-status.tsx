"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type StudioSaveStatus = { artworkDirty: boolean; setArtworkDirty: (dirty: boolean) => void };
const StudioSaveStatusContext = createContext<StudioSaveStatus | null>(null);

export function StudioSaveStatusProvider({ children }: { children: ReactNode }) {
  const [artworkDirty, setArtworkDirty] = useState(false);
  return (
    <StudioSaveStatusContext.Provider value={{ artworkDirty, setArtworkDirty }}>
      {children}
    </StudioSaveStatusContext.Provider>
  );
}

export function useStudioArtworkStatus() {
  const context = useContext(StudioSaveStatusContext);
  if (!context) throw new Error("Studio artwork status requires its provider.");
  return context;
}

export function StudioUnsavedIndicator({ savedLabel }: { savedLabel: string }) {
  const { artworkDirty } = useStudioArtworkStatus();
  return (
    <span className={`autosave-indicator${artworkDirty ? " is-unsaved" : ""}`} role="status">
      <i aria-hidden="true" />
      {artworkDirty ? "Unsaved artwork" : savedLabel}
    </span>
  );
}
