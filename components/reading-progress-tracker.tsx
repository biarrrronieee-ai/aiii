"use client";

import { useEffect, useRef, useState } from "react";
import { saveReadingProgress } from "@/app/actions";

export function ReadingProgressTracker({ projectId, chapterId }: { projectId: string; chapterId: string }) {
  const lastSavedPage = useRef(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const pages = Array.from(document.querySelectorAll<HTMLElement>("[data-reader-page]"));
    if (!pages.length || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      const mostVisible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!mostVisible) return;
      const pageNumber = Number((mostVisible.target as HTMLElement).dataset.readerPage);
      if (!Number.isInteger(pageNumber) || pageNumber === lastSavedPage.current) return;
      lastSavedPage.current = pageNumber;
      void saveReadingProgress(projectId, chapterId, pageNumber)
        .then((result) => {
          if (result.error) {
            lastSavedPage.current = 0;
            setError(result.error);
          }
        })
        .catch(() => {
          lastSavedPage.current = 0;
          setError("Unable to save your reading progress.");
        });
    }, { threshold: [0.5, 0.8] });
    pages.forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, [chapterId, projectId]);

  return error ? <p className="reader-progress-error" role="status">{error}</p> : null;
}
