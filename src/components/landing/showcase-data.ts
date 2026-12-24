/**
 * Fictional content for the landing-page product showcase. None of these
 * clients or projects are real; the copy only needs to look like a plausible
 * RequireX workspace mid-generation.
 */

export const SHOWCASE_PROJECTS = [
  { name: "Halcyon Rover Fleet Console", meta: "Generating…" },
  { name: "Nightjar Multiplayer Backend", meta: "2h ago" },
  { name: "Skyline Drone Inspections", meta: "5h ago" },
  { name: "Pixelforge Level Editor", meta: "Yesterday" },
  { name: "Atlas Exosuit Telemetry", meta: "Yesterday" },
  { name: "Ember Esports Tournament Hub", meta: "Mon" },
  { name: "Lumen AR Museum Guide", meta: "Mon" },
  { name: "Orbit Ground Station", meta: "12 Dec" },
  { name: "Quanta Chess Coach", meta: "9 Dec" },
  { name: "Tidal Smart Aquarium", meta: "2 Dec" },
] as const;

export type ShowcaseSourceKind = "audio" | "pdf" | "text" | "image";

export const SHOWCASE_SOURCES: Array<{
  name: string;
  kind: ShowcaseSourceKind;
  meta: string;
}> = [
  { name: "Kickoff call with Mara.m4a", kind: "audio", meta: "Transcribed" },
  { name: "Rover spec v3.pdf", kind: "pdf", meta: "24 pages" },
  { name: "Ops team chat export", kind: "text", meta: "312 messages" },
  { name: "Depot floor plan.png", kind: "image", meta: "Image" },
];

export type ShowcaseLine =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "claim"; text: string; refs: string[] }
  | { kind: "question"; text: string; refs: string[] }
  | { kind: "reason"; text: string };

export const SHOWCASE_LINES: ShowcaseLine[] = [
  { kind: "title", text: "Brief Version 2" },
  { kind: "heading", text: "Summary" },
  {
    kind: "claim",
    text: "Halcyon needs a web console to monitor and dispatch its fleet of 40 sidewalk delivery rovers in real time.",
    refs: ["S1"],
  },
  {
    kind: "claim",
    text: "Operators see live position, battery and camera feed for each rover, and can take manual control when one gets stuck.",
    refs: ["S2", "S3"],
  },
  { kind: "heading", text: "Goals" },
  {
    kind: "claim",
    text: "Cut stuck-rover recovery time from 9 minutes to under 2.",
    refs: ["S1"],
  },
  {
    kind: "claim",
    text: "Let one operator supervise 15 rovers at once instead of 5.",
    refs: ["S3"],
  },
  { kind: "heading", text: "Ambiguities" },
  {
    kind: "question",
    text: "If a rover loses signal mid-route, should it return to the depot or wait in place?",
    refs: ["S2"],
  },
  {
    kind: "reason",
    text: "The spec says “fail safe”, but the kickoff call describes both behaviours.",
  },
  { kind: "heading", text: "Follow-up questions" },
  {
    kind: "question",
    text: "Who is allowed to take manual control of a rover?",
    refs: ["S1"],
  },
];

export const SHOWCASE_CLIENT = {
  project: "Halcyon Robotics",
  question: "Who is allowed to take manual control of a rover?",
  answer:
    "Only shift leads, and every takeover should be logged with a reason.",
  author: "Mara Okafor",
};

export type ShowcaseDiffRow = {
  kind: "same" | "added" | "removed";
  old?: number;
  new?: number;
  text: string;
};

export const SHOWCASE_DIFF: ShowcaseDiffRow[] = [
  { kind: "same", old: 2, new: 2, text: "SUMMARY" },
  {
    kind: "same",
    old: 3,
    new: 3,
    text: "Halcyon needs a web console to monitor and dispatch its fleet of 40 sidewalk delivery rovers.",
  },
  {
    kind: "removed",
    old: 4,
    text: "Operators see live position and battery for each rover.",
  },
  {
    kind: "added",
    new: 4,
    text: "Operators see live position, battery and camera feed for each rover, and can take manual control when one gets stuck.",
  },
  { kind: "same", old: 5, new: 5, text: "GOALS" },
  {
    kind: "same",
    old: 6,
    new: 6,
    text: "Cut stuck-rover recovery time from 9 minutes to under 2.",
  },
  {
    kind: "added",
    new: 7,
    text: "Let one operator supervise 15 rovers at once instead of 5.",
  },
  { kind: "same", old: 7, new: 8, text: "AMBIGUITIES" },
  {
    kind: "removed",
    old: 8,
    text: "Should the console support more than one depot?",
  },
  {
    kind: "added",
    new: 9,
    text: "If a rover loses signal mid-route, should it return to the depot or wait in place?",
  },
];

export const SHOWCASE_REVISIONS = [
  { title: "Brief Version 2", meta: "Regenerated · 4 min ago", active: true },
  { title: "Client comment", meta: "Mara Okafor · 1 hour ago" },
  { title: "Brief Version 1", meta: "Generated · Yesterday" },
] as const;

export const SHOWCASE_FINALIZED: Array<{
  heading: string;
  items: Array<{ id?: string; text: string }>;
}> = [
  {
    heading: "Project Overview",
    items: [
      {
        text: "A web console for Halcyon operators to monitor, dispatch and remotely recover a fleet of 40 sidewalk delivery rovers across two depots.",
      },
    ],
  },
  {
    heading: "Main Features",
    items: [
      { id: "F-01", text: "Live fleet map with position, battery and status" },
      { id: "F-02", text: "Per-rover camera feed with manual takeover" },
      { id: "F-03", text: "Route dispatch and re-routing from the map" },
    ],
  },
  {
    heading: "Functional Requirements",
    items: [
      {
        id: "FR-04",
        text: "Only shift leads can take manual control; every takeover is logged with a reason.",
      },
      {
        id: "FR-05",
        text: "A rover that loses signal waits in place for 60 seconds, then returns to the nearest depot.",
      },
    ],
  },
  {
    heading: "Non-Functional Requirements",
    items: [
      {
        id: "NFR-01",
        text: "Map positions refresh at least once per second for the full fleet.",
      },
    ],
  },
];

export const SHOWCASE_COMMENT = {
  author: "Mara Okafor",
  text: "Operators need the camera feed too, and a way to drive a rover that's stuck.",
};
