import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Layers3, PenLine, Sparkles } from "lucide-react";
import { SiteHeader } from "@/components/site-header";

const steps = [
  { number: "01", title: "Shape the story", text: "Build your world, outline chapters, and write scenes in a calm, focused workspace.", icon: PenLine },
  { number: "02", title: "Bring it to life", text: "Sketch right on the page, bring in your own artwork, and keep every draft together.", icon: Layers3 },
  { number: "03", title: "Share your world", text: "Publish when you're ready. Your readers get a beautiful, easy-to-follow experience.", icon: BookOpen },
];

export default function HomePage() {
  return (
    <main>
      <SiteHeader />
      <section className="hero-section">
        <div className="hero-copy">
          <div className="hero-kicker"><span className="kicker-star">✳</span> YOUR STORY DESERVES A STUDIO</div>
          <h1>Make stories<br />worth <em>turning pages for.</em></h1>
          <p className="hero-description">A quiet place to write, draw, and bring your manga or manhwa to life — from the first rough idea to the final page.</p>
          <div className="hero-ctas">
            <Link href="/signup" className="button button-dark button-large">Create your first story <ArrowUpRight size={17} /></Link>
            <Link href="#how-it-works" className="text-link">Explore the studio <ArrowDown size={15} /></Link>
          </div>
          <div className="hero-proof"><div className="avatar-stack"><span>M</span><span>A</span><span>J</span></div><p>Made for independent storytellers<br /><b>and the worlds only you can imagine.</b></p></div>
        </div>
        <div className="hero-art" aria-label="Illustration of manga panels on a creator's desk">
          <div className="hero-art-glow" />
          <div className="art-note note-top"><span className="note-icon">✳</span><span>YOUR NEXT<br />CHAPTER STARTS HERE</span></div>
          <div className="manga-sheet sheet-back">
            <div className="sheet-caption">STORYBOARD / 001</div>
            <div className="panel panel-tall"><div className="moon" /><div className="silhouette"><i /><b /></div><div className="speed-lines" /></div>
            <div className="panel-row"><div className="panel panel-small"><span className="bubble">…</span></div><div className="panel panel-small blush"><span className="face">◡</span></div></div>
          </div>
          <div className="manga-sheet sheet-front">
            <div className="sheet-caption">A STORY BY YOU <span>✦</span></div>
            <div className="cover-art"><div className="sunset-sun" /><div className="cover-mountain" /><div className="cover-character"><i /><b /></div><span className="sparkle sparkle-one">✦</span><span className="sparkle sparkle-two">✳</span></div>
            <div className="cover-title">THE<br /><em>OTHER</em><br />SIDE</div>
            <div className="cover-footer">A BRAND NEW WORLD AWAITS</div>
          </div>
          <div className="art-note note-bottom"><Sparkles size={15} /><span>WORDS + ART<br />ALL IN ONE PLACE</span></div>
          <div className="floating-pencil"><PenLine size={18} /></div>
        </div>
      </section>
      <div className="ticker" aria-label="Studio features"><div className="ticker-track"><span>WRITE WITH INTENTION</span><i>✳</i><span>DRAW YOUR OWN WORLD</span><i>✳</i><span>PUBLISH AT YOUR PACE</span><i>✳</i><span>WRITE WITH INTENTION</span><i>✳</i><span>DRAW YOUR OWN WORLD</span><i>✳</i><span>PUBLISH AT YOUR PACE</span></div></div>
      <section className="intro-section" id="features">
        <div><span className="eyebrow">A home for your imagination</span><h2>Every great story<br />starts <em>somewhere.</em></h2></div>
        <div className="intro-aside"><p>That somewhere can be here. MangaManhwa Studio brings your writing, sketches, and finished chapters under one roof — so you can spend less time organizing and more time creating.</p><Link className="text-link" href="/signup">Find your starting point <ArrowRight size={15} /></Link></div>
      </section>
      <section className="steps-section" id="how-it-works">
        {steps.map(({ number, title, text, icon: Icon }) => (
          <article className="step-card" key={number}>
            <div className="step-top"><span>{number} / 03</span><Icon size={20} strokeWidth={1.6} /></div>
            <h3>{title}</h3><p>{text}</p>
            <div className={`step-illustration step-illustration-${number}`}>
              {number === "01" && <><div className="mini-lines"><i /><i /><i /><i /></div><span className="mini-stamp">THE<br />BEGINNING</span></>}
              {number === "02" && <><div className="mini-panels"><i /><i /><i /></div><div className="mini-pencil">✎</div></>}
              {number === "03" && <><div className="mini-reader"><b>CHAPTER 01</b><i /><i /><i /></div><span className="mini-heart">♡</span></>}
            </div>
          </article>
        ))}
      </section>
      <section className="closing-cta">
        <div className="closing-orbit">✳</div>
        <span className="eyebrow">The blank page is yours</span>
        <h2>Go on. Make<br /><em>something unforgettable.</em></h2>
        <Link href="/signup" className="button button-dark button-large">Start your free studio <ArrowUpRight size={17} /></Link>
        <p>No complicated setup. Just you, your story, and a fresh page.</p>
      </section>
      <footer className="site-footer"><Link href="/" className="brand"><span className="brand-mark"><PenLine size={15} /></span>MangaManhwa<span className="brand-light"> Studio</span></Link><span>Made for stories still finding their shape.</span><span>© 2026 MangaManhwa Studio</span></footer>
    </main>
  );
}
