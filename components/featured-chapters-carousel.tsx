"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import { useRef } from "react";

export type FeaturedChapter = {
  title: string;
  chapterTitle: string;
  genre: string;
  creator: string;
  creatorHref: string;
  imageUrl: string | null;
  href: string;
};

export function FeaturedChaptersCarousel({ chapters }: { chapters: FeaturedChapter[] }) {
  const trackRef = useRef<HTMLDivElement>(null);

  function scroll(direction: -1 | 1) {
    trackRef.current?.scrollBy({ left: direction * 360, behavior: "smooth" });
  }

  return (
    <div className="featured-carousel">
      <div className="featured-carousel-controls">
        <button type="button" onClick={() => scroll(-1)} aria-label="Previous featured chapters"><ArrowLeft size={17} /></button>
        <button type="button" onClick={() => scroll(1)} aria-label="Next featured chapters"><ArrowRight size={17} /></button>
      </div>
      <div className="featured-track" ref={trackRef} role="list" aria-label="Featured chapters">
        {chapters.map((chapter) => (
          <article className="featured-card" key={chapter.href} role="listitem">
            <Link href={chapter.href} className="featured-card-art" aria-label={`Read ${chapter.chapterTitle} from ${chapter.title}`}>
              {chapter.imageUrl
                ? <Image src={chapter.imageUrl} alt="" width={560} height={390} unoptimized />
                : <div className="featured-card-placeholder"><BookOpen size={24} /><span>{chapter.title.slice(0, 1)}</span></div>}
              <span className="featured-card-genre">{chapter.genre}</span>
            </Link>
            <div className="featured-card-info">
              <span>BY <Link href={chapter.creatorHref}>{chapter.creator}</Link></span>
              <Link href={chapter.href} className="featured-card-title">{chapter.title}</Link>
              <span className="featured-card-chapter">{chapter.chapterTitle}</span>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
