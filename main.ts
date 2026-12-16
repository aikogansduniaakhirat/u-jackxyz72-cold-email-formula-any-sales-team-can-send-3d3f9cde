// make.fun bounty entry: "Cold Email Formula Any Sales Team Can Send".
// Writes one reusable cold email formula to ${MAKEFUN_OUTPUT_DIR:-/output}/entry.txt.
// Standard library only, no network, deterministic bytes for identical input.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// The four labelled parts a rep must see at a glance.
type Part = "SUBJECTS" | "OPENER" | "CTA" | "FOLLOW-UP";

// Which judging criterion each guard protects, kept next to the guard itself.
type Guard = {
  part: Part;
  criterion: string;
  test: (text: string) => boolean;
  failure: string;
};

type Formula = {
  text: string;
  subjectCount: number;
  placeholders: readonly string[];
  guards: readonly Guard[];
};

const pickSubjects = (text: string): string[] =>
  text
    .split("\n")
    .filter((line) => /^\d\.\s/.test(line));

// The body of one labelled block: everything after the label, up to the next label.
const section = (text: string, label: Part, next?: Part): string => {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(label));
  if (start < 0) return "";
  const stop = next ? lines.findIndex((line, i) => i > start && line.startsWith(next)) : -1;
  return lines.slice(start + 1, stop < 0 ? undefined : stop).join("\n");
};

const PLACEHOLDERS = [
  "[First Name]",
  "[Company]",
  "[role]",
  "[specific detail]",
  "[pain]",
  "[area]",
  "[metric]",
  "[Product]",
  "[outcome]",
] as const;

// All four labels must survive verbatim so a rep sees the parts at a glance.
const REQUIRED_PARTS: readonly Part[] = ["SUBJECTS", "OPENER", "CTA", "FOLLOW-UP"];

// Hard ceiling from the bounty rules, asserted before any byte is written.
const MAX_CHARS = 1000;

// A phone shows roughly 45 characters of a subject line before it is cut off.
const MAX_SUBJECT_CHARS = 45;

const TEXT = [
  "COLD EMAIL FORMULA - works for any product",
  "",
  "SUBJECTS (pick one, under 45 characters)",
  "1. [Company]: a 2-line fix for [pain]",
  "2. [role] at [Company]: [Product] idea",
  "3. [Product], built for [area] teams",
  "",
  "OPENER (2 sentences - fill brackets, then send)",
  "Hi [First Name] - saw [specific detail], which usually means [pain] is",
  "eating [metric] at [Company]. [Product] gives [role]s [outcome] in weeks.",
  "",
  "CTA (one ask)",
  "Open to a 15-minute call next week?",
  "",
  "FOLLOW-UP (3 days later, same thread)",
  "Hi [First Name] - is [pain] a priority this quarter? If not, reply STOP",
  "and I will close the loop for good - no follow-ups, no hard feelings.",
  "",
].join("\n");

const formula: Formula = {
  text: TEXT,
  subjectCount: pickSubjects(TEXT).length,
  placeholders: PLACEHOLDERS,
  guards: [
    {
      part: "SUBJECTS",
      criterion: "criterion 2 - three distinct, specific, phone-short subject lines",
      test: (text) => pickSubjects(text).length === 3,
      failure: "expected exactly 3 numbered subject lines, found none or a different count",
    },
    {
      part: "SUBJECTS",
      criterion: "criterion 2 - every subject fits a phone lock screen",
      test: (text) =>
        pickSubjects(text).every(
          (line) => [...line.replace(/^\d\.\s/, "")].length <= MAX_SUBJECT_CHARS,
        ),
      failure: `a subject line is longer than ${MAX_SUBJECT_CHARS} characters and will be truncated`,
    },
    {
      part: "OPENER",
      criterion: "criterion 3 - 1-2 sentence opener with obvious fill-in placeholders",
      test: (text) => {
        const body = section(text, "OPENER", "CTA");
        return (
          body.includes("[specific detail]") &&
          body.includes("[Company]") &&
          body.includes("[role]") &&
          body.includes("[pain]")
        );
      },
      failure: "opener block or its [specific detail]/[Company]/[role]/[pain] placeholders are missing",
    },
    {
      part: "OPENER",
      criterion: "criterion 1 - the opener must name what is being sold, via a [Product] slot",
      test: (text) => section(text, "OPENER", "CTA").includes("[Product]"),
      failure:
        "the opener never names what is being sold: the [Product] placeholder is missing from the OPENER block, so the email cannot carry a product",
    },
    {
      part: "CTA",
      criterion: "criterion 4 - one ask only, so exactly one question mark in the CTA body",
      test: (text) => {
        const body = section(text, "CTA", "FOLLOW-UP");
        return body.includes("15-minute call") && body.split("?").length - 1 === 1;
      },
      failure:
        "the CTA body must hold exactly one question mark and the '15-minute call' ask; a second question mark means a second ask",
    },
    {
      part: "FOLLOW-UP",
      criterion: "criterion 5 - short copy-paste-ready follow-up with graceful exit",
      test: (text) =>
        text.includes("FOLLOW-UP") && text.includes("priority") && text.includes("STOP"),
      failure: "follow-up block, its priority yes/no question, or its STOP exit is missing",
    },
  ],
};

const fail = (name: string, message: string): never => {
  throw new Error(`guard failed [${name}]: ${message}`);
};

const assertBudget = (text: string): number => {
  const used = [...text].length;
  if (used < 1 || used > MAX_CHARS) {
    fail("budget", `character length ${used} is outside 1..${MAX_CHARS}, refusing to write`);
  }
  return used;
};

const run = (): void => {
  const text = formula.text;
  const bytes = Buffer.from(text, "utf8");

  if (text.includes("\r")) fail("newlines", "text contains a carriage return");
  if (!text.endsWith("\n")) fail("newlines", "text must end with a single trailing newline");
  if (text.endsWith("\n\n")) fail("newlines", "text must end with AT MOST one trailing newline");

  if (text.trim().length === 0) fail("content", "text is only white space");

  for (const [index, ch] of [...text].entries()) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 && ch !== "\n") fail("ascii", `control byte 0x${code.toString(16)} at index ${index}`);
    if (code > 0x7e) fail("ascii", `non-printable-ASCII character U+${code.toString(16)} at index ${index}`);
  }
  if (bytes.length !== [...text].length) {
    fail("bytes", `byte length ${bytes.length} differs from character length ${[...text].length}`);
  }

  const length = assertBudget(text);

  // Verify the four parts by name first, so the reason a gate trips is obvious.
  for (const part of REQUIRED_PARTS) {
    if (!text.includes(part)) fail(part, `required part "${part}" is missing by name`);
  }

  for (const guard of formula.guards) {
    if (!guard.test(text)) fail(guard.part, `${guard.criterion} -> ${guard.failure}`);
  }

  // Re-assert the budget last: nothing reaches disk unless it still fits.
  assertBudget(text);

  const outputDir = process.env["MAKEFUN_OUTPUT_DIR"] ?? "/output";
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, "entry.txt"), text, { encoding: "utf8" });

  console.log(`wrote ${join(outputDir, "entry.txt")}`);
  console.log(`chars: ${length}`);
  console.log(`bytes: ${bytes.length}`);
  console.log(`subjects: ${formula.subjectCount}`);
  console.log(`placeholders: ${formula.placeholders.join(" ")}`);
};

run();
