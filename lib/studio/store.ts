import { createStore } from "zustand/vanilla";
import { createStudioDocument, type StudioDocument } from "./model";

export type StudioWorkspaceState = {
  activePageId: string;
  pages: Record<string, StudioDocument>;
  updateDocument: (update: (current: StudioDocument) => StudioDocument) => void;
};

export function createStudioStore(pageId: string) {
  const document = createStudioDocument(pageId);
  return createStore<StudioWorkspaceState>((set) => ({
    activePageId: pageId,
    pages: { [pageId]: document },
    updateDocument: (update) => set((state) => ({
      pages: {
        ...state.pages,
        [state.activePageId]: update(state.pages[state.activePageId]),
      },
    })),
  }));
}
