"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Download, X } from "lucide-react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export function InstallAppButton() {
  const [installed, setInstalled] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const promptEvent = useRef<InstallPromptEvent | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setInstalled(
      window.matchMedia("(display-mode: standalone)").matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );

    function handleInstallPrompt(event: Event) {
      event.preventDefault();
      promptEvent.current = event as InstallPromptEvent;
    }

    function handleInstalled() {
      promptEvent.current = null;
      setInstalled(true);
    }

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (showInstructions && !dialog.open) dialog.showModal();
    if (!showInstructions && dialog.open) dialog.close();
  }, [showInstructions]);

  async function handleInstall() {
    if (!promptEvent.current) {
      setShowInstructions(true);
      return;
    }

    try {
      const event = promptEvent.current;
      promptEvent.current = null;
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch (error) {
      console.error("Unable to open the app install prompt.", error);
      setShowInstructions(true);
    }
  }

  return (
    <>
      {!installed && (
        <button
          aria-label="Install app · I-install ang app"
          className="button button-quiet install-app-button"
          onClick={() => void handleInstall()}
          title="Install app · I-install ang app"
          type="button"
        >
          <Download size={15} aria-hidden="true" />
          <span>Install app <small lang="fil">I-install</small></span>
        </button>
      )}
      <dialog
        aria-labelledby="install-dialog-title"
        className="install-dialog"
        onClose={() => setShowInstructions(false)}
        ref={dialogRef}
      >
        <div className="install-dialog-heading">
          <span className="install-dialog-icon"><Download size={18} aria-hidden="true" /></span>
          <button aria-label="Close · Isara" className="install-dialog-close" onClick={() => dialogRef.current?.close()} type="button">
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <h2 id="install-dialog-title">Install Manga Studio <span lang="fil">· I-install ang Manga Studio</span></h2>
        <p>On Android, open this site in Chrome, tap <strong>⋮ Menu</strong>, then choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
        <p lang="fil">Sa Android, buksan ang site na ito sa Chrome, i-tap ang <strong>⋮ Menu</strong>, at piliin ang <strong>Install app</strong> o <strong>Add to Home screen</strong>.</p>
        <small>This installs the web app; it isn’t an APK or a Play Store download. / Web app ito, hindi APK o download mula sa Play Store.</small>
        <button className="button button-dark install-dialog-done" onClick={() => dialogRef.current?.close()} type="button">
          <Check size={15} aria-hidden="true" />Got it · Naiintindihan ko
        </button>
      </dialog>
    </>
  );
}
