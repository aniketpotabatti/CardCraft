import { nanoid } from "nanoid";
import { createSlide, createTextLayer } from "./document";
import type { AspectId, Layer, ShapeLayer, Slide, TextLayer } from "./types";

export type TemplateCategory = "Quote" | "Metric" | "Announcement" | "Carousel" | "Podcast" | "Review" | "Event";

export interface StarterTemplate {
  id: string;
  title: string;
  description: string;
  category: TemplateCategory;
  createPages: () => Slide[];
}

function page(name: string, color: string, layers: Layer[], aspect: AspectId = "ig-portrait"): Slide {
  const slide = createSlide(aspect);
  return { ...slide, name, background: { kind: "solid", color }, layers, watermark: { ...slide.watermark, enabled: false } };
}

function type(text: string, x: number, y: number, width: number, fontSize: number, color: string, style: Partial<TextLayer> = {}) {
  return createTextLayer({ text, x, y, width, fontSize, color, fontFamily: "DM Sans", lineHeight: 1.06, ...style });
}

function shape(fill: string, x: number, y: number, width: number, height: number, style: Partial<ShapeLayer> = {}): ShapeLayer {
  return { id: nanoid(), type: "shape", shape: "rect", x, y, width, height, fill, cornerRadius: 0, rotation: 0, ...style };
}

const ink = "#171922";
const paper = "#F6F1E8";
const lilac = "#D6C6F5";
const citrus = "#E2F47B";
const plum = "#41263C";
const cobalt = "#233BBE";

function label(text: string, y: number, color: string, x = 80, width = 920) {
  return type(text, x, y, width, 24, color, { fontFamily: "Space Grotesk", fontWeight: 700, letterSpacing: 3 });
}

function editorialNote() {
  return page("The quiet edit", paper, [
    label("THE QUIET EDIT", 80, plum),
    shape(plum, 80, 137, 920, 2),
    shape("#E9BAAD", 680, 208, 294, 294, { shape: "ellipse" }),
    type("“", 120, 245, 380, 214, plum, { fontFamily: "Instrument Serif" }),
    type("Make room for\nbetter questions.", 80, 480, 940, 129, plum, { fontFamily: "Instrument Serif", lineHeight: 0.93 }),
    shape(plum, 80, 1127, 920, 2),
    label("A NOTE FROM YOUR STUDIO", 1175, plum),
  ]);
}

function productTile() {
  return page("Meet Orbit", cobalt, [
    label("ORBIT STUDIO", 80, "#FFFFFF"),
    type("Work in sync.", 80, 202, 940, 120, "#FFFFFF", { fontFamily: "Space Grotesk", fontWeight: 700, letterSpacing: -6 }),
    type("A calmer way to plan projects together.", 86, 365, 870, 40, "#D8DEFF"),
    shape("#425BE4", 105, 515, 870, 598, { cornerRadius: 48, rotation: -5 }),
    shape("#FBFAFF", 140, 542, 800, 540, { cornerRadius: 34 }),
    shape(lilac, 188, 610, 218, 410, { cornerRadius: 20 }),
    shape(citrus, 438, 610, 454, 158, { cornerRadius: 20 }),
    shape("#E3E5F5", 438, 792, 214, 228, { cornerRadius: 20 }),
    shape("#F1D5DB", 678, 792, 214, 228, { cornerRadius: 20 }),
    type("Today", 469, 661, 390, 48, ink, { fontWeight: 700 }),
    label("MEET ORBIT", 1220, "#FFFFFF"),
  ]);
}

function resultsCard() {
  return page("The results brief", "#182A23", [
    label("FIELDWORK  /  RESULTS BRIEF", 84, citrus),
    type("+48%", 74, 230, 930, 240, citrus, { fontFamily: "Space Grotesk", fontWeight: 700, letterSpacing: -12 }),
    type("More readers finished the story.", 84, 527, 870, 60, "#F2F8EA", { fontWeight: 700 }),
    shape("#547565", 80, 1122, 920, 2),
    ...[113, 160, 222, 286, 370].map((height, index) =>
      shape(index === 4 ? citrus : "#789985", 96 + index * 183, 1120 - height, 141, height, { cornerRadius: 16 })),
    label("SAMPLE METRIC  /  QUARTERLY REVIEW", 1200, "#D7E7D5"),
  ]);
}

function eventPoster() {
  return page("After Hours", "#F2C9CF", [
    label("OPEN STUDIO SERIES", 78, plum),
    type("After\nHours", 78, 182, 900, 222, plum, { fontFamily: "Instrument Serif", lineHeight: 0.82 }),
    shape("#EF927A", 665, 630, 290, 290, { shape: "ellipse" }),
    shape(plum, 684, 650, 254, 250, { shape: "ellipse", fillVisible: false, stroke: plum, strokeWidth: 3 }),
    shape(plum, 80, 1010, 920, 2),
    type("Friday, May 15   ·   7 PM", 80, 1050, 920, 54, plum, { fontWeight: 700 }),
    type("Studio No. 4  /  Doors open at 6:30 PM", 80, 1134, 920, 34, plum),
    label("RSVP AT YOURSTUDIO.COM", 1256, plum),
  ]);
}

function customerStory() {
  return page("Notes from a customer", "#F9F7F2", [
    label("FIELD NOTES  /  CUSTOMER STORIES", 76, ink),
    shape(lilac, 64, 205, 952, 897, { cornerRadius: 44 }),
    type("“We went from keeping track to actually working together.”", 123, 338, 836, 105, "#302343", { fontFamily: "Instrument Serif", lineHeight: 0.96 }),
    shape("#302343", 125, 840, 828, 2),
    type("Maya Chen", 125, 882, 790, 44, "#302343", { fontWeight: 700 }),
    type("Operations Lead · Studio Example", 125, 951, 790, 36, "#302343"),
    label("IN THEIR WORDS", 1210, ink),
  ]);
}

function podcastCover() {
  return page("Working Out Loud", "#211D32", [
    label("EPISODE 024", 84, "#F6E9EF"),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((_, index) =>
      shape(index % 2 ? lilac : "#F4AB8E", 669 + index * 38, 411 - (index % 3) * 39, 20, 180 + (index % 3) * 78, { cornerRadius: 10 })),
    type("Working\nOut Loud", 78, 300, 870, 143, "#F6E9EF", { fontFamily: "Space Grotesk", fontWeight: 700, lineHeight: 0.9, letterSpacing: -8 }),
    shape("#9A83B2", 80, 1089, 920, 2),
    type("How good teams share unfinished work", 80, 1140, 920, 49, "#F6E9EF"),
  ]);
}

const launchStories = [
  ["Cover", "Introducing\nOrbit.", "A clearer way for small teams to ship together."],
  ["The problem", "Less chasing.\nMore doing.", "Give every project one place for decisions, tasks, and updates."],
  ["The feature", "See what’s\nnext.", "Move from an idea to a plan with a timeline your whole team can read."],
  ["The workflow", "Make the\nwork visible.", "Share progress as it happens, so weekly updates write themselves."],
  ["Call to action", "Your next\nproject starts\nhere.", "Try Orbit today at yourstudio.com."],
] as const;

function launchCarousel() {
  return launchStories.map(([name, heading, body], index) => {
    const dark = index === 0 || index === launchStories.length - 1;
    const background = dark ? cobalt : ["", "#EDEEFF", lilac, citrus][index];
    const foreground = dark ? "#FFFFFF" : ink;
    return page(`Orbit · ${name}`, background, [
      label("ORBIT STUDIO", 78, foreground),
      shape(foreground, 80, 138, 920, 2),
      shape(dark ? "#6980F2" : cobalt, 746, 220, 250, 250, { shape: "ellipse" }),
      shape(background, 790, 264, 162, 162, { shape: "ellipse" }),
      type(heading, 78, 545, 930, 130, foreground, { fontFamily: "Space Grotesk", fontWeight: 700, lineHeight: 0.9, letterSpacing: -7 }),
      type(body, 83, 980, 865, 43, foreground, { lineHeight: 1.2 }),
      shape(foreground, 80, 1175, 920, 2),
      label(`PRODUCT LAUNCH  /  0${index + 1}`, 1220, foreground),
    ]);
  });
}

function studioCarousel() {
  return [
    ["Cover", "A better\ndesign brief.", "Three questions to answer before starting a project."],
    ["Audience", "Who is\nit for?", "Name the audience and the moment they’ll see your design."],
    ["Message", "What matters\nmost?", "Choose the single idea someone should remember tomorrow."],
    ["Action", "What happens\nnext?", "Decide what the audience should do after seeing the design."],
  ].map(([name, heading, body], index) =>
    page(`Studio Notes · ${name}`, paper, [
      label("STUDIO NOTES", 80, plum),
      shape(plum, 80, 139, 920, 2),
      shape(index % 2 ? "#DECFED" : "#F0BCAF", 80, 218, 920, 763, { cornerRadius: 32 }),
      label(index ? `QUESTION 0${index}` : "THE BRIEFING GUIDE", 277, plum, 128, 820),
      type(heading, 123, 395, 830, 137, plum, { fontFamily: "Instrument Serif", lineHeight: 0.91 }),
      type(body, 83, 1050, 880, 42, plum, { lineHeight: 1.2 }),
      label(`FIELD GUIDE  /  0${index + 1}`, 1237, plum),
    ]));
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  { id: "orbit-launch", title: "Orbit Product Launch", description: "A cover, problem, feature, workflow, and closing call to action.", category: "Carousel", createPages: launchCarousel },
  { id: "quiet-edit", title: "The Quiet Edit", description: "An editorial quote in warm paper tones.", category: "Quote", createPages: () => [editorialNote()] },
  { id: "orbit-release", title: "Meet Orbit", description: "A launch announcement with an editable product illustration.", category: "Announcement", createPages: () => [productTile()] },
  { id: "fieldwork-results", title: "Fieldwork Results", description: "A big-number results brief with editable chart bars.", category: "Metric", createPages: () => [resultsCard()] },
  { id: "studio-notes", title: "Studio Notes", description: "Four slides for an educational carousel or a practical guide.", category: "Carousel", createPages: studioCarousel },
  { id: "after-hours", title: "After Hours", description: "An expressive event poster with space for the date, venue, and RSVP.", category: "Event", createPages: () => [eventPoster()] },
  { id: "in-their-words", title: "In Their Words", description: "A customer testimonial with an editorial type hierarchy.", category: "Review", createPages: () => [customerStory()] },
  { id: "working-out-loud", title: "Working Out Loud", description: "A podcast episode cover with editable waveform marks.", category: "Podcast", createPages: () => [podcastCover()] },
];
