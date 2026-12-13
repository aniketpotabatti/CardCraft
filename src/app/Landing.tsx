import {lazy, Suspense, useState} from "react";
import { Menu, ArrowRight, ArrowUpRight } from "lucide-react";
import { AppearancePicker } from "./AppearancePicker";
import "./landing.css";

const ResizeDemo=lazy(()=>import("./ResizeDemo"));
const repo="https://github.com/aniketpotabatti/CardCraft";
const examples=["After Hours","Fieldwork Results","The Quiet Edit","Working Out Loud"];
const questions=[
  ["Do I need an account?", "No. You can create and export designs without signing in or entering an API key."],
  ["Where are my projects saved?", "Projects and imported assets stay in this browser’s local database. Export a .cardcraft file from the workspace before switching devices or clearing site data."],
  ["Can I work offline?", "After the installed app has cached its files, you can edit local designs offline. Gemini, Unsplash, review links and live collaboration need a connection."],
  ["Can I host my own copy?", "Yes. The editor runs on static hosting. The setup guide covers the optional Node service for review links and Unsplash."],
];
export function Landing() {
  const [demo,setDemo]=useState(false);
  const [expanded,setExpanded]=useState(false);
  return <main className="cc-site">
    <header><nav>
      <a className="cc-word" href="#/welcome"><img src="/favicon.svg" width="30" alt=""/>CardCraft</a>
      <button className="cc-menu" aria-label="Menu" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}><Menu size={19}/></button>
      <div className="cc-links" data-open={expanded} onClick={()=>setExpanded(false)}>
        <button onClick={()=>document.getElementById("tools")?.scrollIntoView()}>Features</button>
        <button onClick={()=>document.getElementById("gallery")?.scrollIntoView()}>Templates</button>
        <a href={repo+"#readme"}>Docs</a><a href={repo}>GitHub <ArrowUpRight size={15}/></a>
      </div>
      <AppearancePicker/>
      <a className="cc-action" href="#/editor">Open editor <ArrowUpRight size={17}/></a>
    </nav></header>
    <section className="cc-hero" data-enter="">
      <div className="cc-intro">
        <h1>Create once.<br/>Design for <em>everywhere.</em></h1>
        <div><p>Make posts, carousels and thumbnails in one open-source studio. Your work saves in your browser.</p>
          <a className="cc-action" href="#/home">Start designing <ArrowRight size={20}/></a>
        </div>
      </div>
      <div className="cc-stage"><img src="/studio.png" width="1440" height="850" alt="CardCraft editor with the After Hours poster, its layers and design controls"/></div>
    </section>
    <section id="gallery">
      <h2>Start with a template.</h2>
      <p>Pick a design to open its editable template in your workspace.</p>
      <div className="cc-examples">{examples.map(title=>
        <a key={title} href={"#/templates/"+encodeURIComponent(title)}>
          <img loading="lazy" width="432" height="540" src={"/"+title.toLowerCase().replaceAll(" ","-")+".png"} alt={title}/>
        </a>)}</div>
      <a className="cc-action" href="#/templates">Browse all templates <ArrowRight size={18}/></a>
    </section>
    <section id="tools">
      <h2>From one post to a campaign.</h2>
      {demo ? <Suspense fallback={<p role="status">Preparing preview…</p>}><ResizeDemo/></Suspense> :
        <button className="cc-action" onClick={()=>setDemo(true)}>Try smart resize <ArrowRight size={18}/></button>}
      <div className="cc-tools">
        <div><h3>Change the format</h3><p>Use Resize into formats to turn a post into a Story or thumbnail. Check each crop and line break before adding the copies.</p></div>
        <div><h3>Reuse your style</h3><p>Set up brand colors, upload fonts and save components. Change the headline or image for each design.</p></div>
        <div><h3>Make a batch</h3><p>Connect text and image layers to CSV columns. Preview a page for each row and export the set as a ZIP.</p></div>
      </div>
    </section>
    <section className="cc-faq"><div><h2>Free to use.<br/>Yours to host.</h2>
      <a href={repo} className="cc-action">View on GitHub <ArrowUpRight size={17}/></a></div>
      <div>{questions.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
    </section>
    <footer><strong>CardCraft</strong><a href={repo+"#self-hosting"}>Setup guide</a><a href={repo+"#contributing"}>Contribute</a><a href={repo+"#license"}>MIT license</a></footer>
  </main>;
}
