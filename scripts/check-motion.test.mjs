import assert from "node:assert/strict";
import test from "node:test";
import { codeProblems, cssProblems } from "./check-motion.mjs";

const css = (text) => cssProblems("apps/web/src/app/globals.css", text).length;
const code = (text, file = "apps/web/src/components/x.tsx") => codeProblems(file, text).length;

test("styles take their times and curves from the tokens", () => {
  assert.equal(css("a { transition: opacity var(--motion-fast) var(--ease-fade); }"), 0);
  assert.equal(css("a { transition: opacity 150ms var(--ease-fade); }"), 1);
  assert.equal(css("a { transition: opacity .3s ease-out; }"), 2);
  assert.equal(css("a { transition-timing-function: cubic-bezier(0, 0, 1, 1) }"), 1);
  assert.equal(css("a { --enter: 120ms; }"), 1);
  assert.equal(css("a { --enter:1.5s }"), 1);
  assert.equal(css("a { transition: all var(--motion-fast); }"), 1);
});

test("loops, zero and comments are fine", () => {
  assert.equal(css("a { animation: turn 1.4s ease-in-out infinite; }"), 0);
  assert.equal(css("a { --enter: 0s; transition-duration: 0.01ms; }"), 0);
  assert.equal(css("/* transition: all 2s ease; */"), 0);
});

test("the tokens and the drawings keep their own values", () => {
  assert.equal(cssProblems("apps/web/src/styles/theme.css", ":root { --x: 100ms; }").length, 0);
  assert.equal(
    cssProblems("apps/web/src/styles/drawings.css", "a { animation: hop 1s ease; }").length,
    0,
  );
});

test("classes take theirs from the tokens too", () => {
  assert.equal(code('<a className="transition-colors duration-(--motion-fast)" />'), 0);
  assert.equal(code('<a className="transition-colors hover:duration-300" />'), 1);
  assert.equal(code('<a className="data-[state=open]:duration-0" />'), 0);
  assert.equal(code('<a className="ease-in-out" />'), 1);
  assert.equal(code('<a className={cn("transition-all")} />'), 1);
  assert.equal(code('<a className="transition" />'), 1);
  assert.equal(code('<a className="data-[state=open]:animate-in" />'), 1);
  assert.equal(code('<a className="transition-[opacity,height]" />'), 1);
  assert.equal(code('<a className="transition-[margin-top_120ms]" />'), 1);
  assert.equal(code('<a className="transition-[opacity,max-height]" />'), 0);
  assert.equal(code('<a className="motion-safe:animate-[hop_900ms_var(--ease-move)]" />'), 1);
});

test("keyframes have a still version", () => {
  assert.equal(code('<a className="animate-pop" />'), 1);
  assert.equal(code('<a className="animate-pop motion-reduce:animate-none" />'), 0);
  assert.equal(code('<a className="motion-safe:animate-spin" />'), 0);
});

test("code animates through the helper", () => {
  assert.equal(code("element.animate([], 200)"), 1);
  assert.equal(code("element?.animate([], 200)"), 1);
  assert.equal(code('animate(element, [], { time: "--motion-fast", curve: "--ease-move" })'), 0);
  assert.equal(code('import { motion } from "motion/react";'), 1);
  assert.equal(code('import { animate } from "@/lib/motion";'), 0);
});
