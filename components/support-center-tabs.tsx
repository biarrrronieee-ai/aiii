"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Bot, ClipboardList, LifeBuoy } from "lucide-react";

const panels = [
  { id: "chat", label: "AI chat", filipino: "Kausap ang AI", icon: Bot },
  { id: "contact", label: "Contact support", filipino: "Makipag-ugnayan", icon: LifeBuoy },
  { id: "history", label: "Request history", filipino: "Kasaysayan", icon: ClipboardList },
] as const;

type PanelId = (typeof panels)[number]["id"];

export function SupportCenterTabs({
  chat,
  contact,
  history,
}: {
  chat: ReactNode;
  contact: ReactNode;
  history: ReactNode;
}) {
  const [activePanel, setActivePanel] = useState<PanelId>("chat");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const content = { chat, contact, history }[activePanel];

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let nextIndex: number;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % panels.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + panels.length) % panels.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = panels.length - 1;
    else return;

    event.preventDefault();
    const nextPanel = panels[nextIndex];
    setActivePanel(nextPanel.id);
    tabRefs.current[nextIndex]?.focus();
  }

  return (
    <section className="support-center">
      <div className="support-tabs" role="tablist" aria-label="Support options · Mga opsyon sa suporta">
        {panels.map(({ id, label, filipino, icon: Icon }, index) => (
          <button
            aria-controls="support-tab-panel"
            aria-selected={activePanel === id}
            className={`support-tab${activePanel === id ? " active" : ""}`}
            id={`support-tab-${id}`}
            key={id}
            onClick={() => setActivePanel(id)}
            onKeyDown={(event) => moveFocus(event, index)}
            ref={(element) => { tabRefs.current[index] = element; }}
            role="tab"
            tabIndex={activePanel === id ? 0 : -1}
            type="button"
          >
            <Icon size={16} aria-hidden="true" />
            <span className="support-tab-label"><span>{label}</span><small lang="fil">{filipino}</small></span>
          </button>
        ))}
      </div>
      <div
        aria-labelledby={`support-tab-${activePanel}`}
        className="support-tab-panel"
        data-panel={activePanel}
        id="support-tab-panel"
        role="tabpanel"
        tabIndex={0}
      >
        {content}
      </div>
    </section>
  );
}
