/**
 * Browser entry ("./browser" export, SPEC §4): core only, no node:*.
 * The web demo's Web Worker imports this; the isomorphism eval (M6) proves
 * it emits byte-identical JSON to the Node build.
 */
export * from "./core/index.js";
