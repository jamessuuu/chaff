/**
 * Markdown parsing (SPEC §3): mdast-util-from-markdown + frontmatter/GFM
 * extensions — pure JS, browser-safe, byte-accurate positions.
 *
 * This module extracts the three structural facts the M1 rules need:
 *  - the YAML frontmatter block (stripped before MEMORY.md measurement),
 *  - block-level HTML comments (stripped before injection — SPEC §2
 *    Decision 2; comments inside code blocks are preserved),
 *  - the ranges @-import scanning must skip (code spans and fenced blocks
 *    per the documented behavior, plus frontmatter and block comments,
 *    which never reach the model).
 *
 * "Block-level" is implemented as top-level (a direct child of the mdast
 * root). Comments nested inside blockquotes/lists are left in place — the
 * conservative reading; revisited with a fixture when the full rule engine
 * lands (M3).
 */
import type { Nodes, Root } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { frontmatter } from "micromark-extension-frontmatter";
import { gfm } from "micromark-extension-gfm";

import { ChaffError } from "./errors.js";

/** Half-open char range [start, end) into normalized text. */
export interface CharRange {
  start: number;
  end: number;
}

export interface ParsedDoc {
  root: Root;
  /** YAML frontmatter block, if present. */
  frontmatter: { range: CharRange; value: string } | null;
  /** Top-level HTML comments — stripped before injection, excluded from resident counts. */
  blockHtmlComments: CharRange[];
  /** Ranges never scanned for @-imports (code spans, fenced/indented code, frontmatter, block comments). */
  importMask: CharRange[];
}

function rangeOf(node: Nodes): CharRange {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined) {
    // mdast-util-from-markdown always provides offsets; missing ones are a bug.
    throw new ChaffError("INTERNAL", `parser produced a ${node.type} node without offsets`);
  }
  return { start, end };
}

function isHtmlComment(value: string): boolean {
  const v = value.trim();
  return v.startsWith("<!--") && v.endsWith("-->");
}

export function parseMarkdown(text: string): ParsedDoc {
  const root = fromMarkdown(text, {
    extensions: [frontmatter(["yaml"]), gfm()],
    mdastExtensions: [frontmatterFromMarkdown(["yaml"]), gfmFromMarkdown()],
  });

  let fm: ParsedDoc["frontmatter"] = null;
  const blockHtmlComments: CharRange[] = [];
  const importMask: CharRange[] = [];

  for (const child of root.children) {
    if (child.type === "yaml") {
      fm = { range: rangeOf(child), value: child.value };
      importMask.push(rangeOf(child));
    } else if (child.type === "html" && isHtmlComment(child.value)) {
      blockHtmlComments.push(rangeOf(child));
      importMask.push(rangeOf(child));
    }
  }

  const visit = (node: Nodes): void => {
    if (node.type === "code" || node.type === "inlineCode") {
      importMask.push(rangeOf(node));
      return;
    }
    if ("children" in node) {
      for (const child of node.children) visit(child);
    }
  };
  visit(root);

  return { root, frontmatter: fm, blockHtmlComments, importMask };
}
