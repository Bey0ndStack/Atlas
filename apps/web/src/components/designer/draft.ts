/**
 * Local draft of unsaved canvas changes (VIS-04). The committed architecture version is immutable; the user's
 * pending work is a stack of edit batches applied on top of it with the shared domain engine — the same code the
 * API runs when the draft is saved — so the canvas never accepts an edit the server would refuse.
 * Undo/redo moves through these local batches; saving turns them into one new architecture version.
 */
import {
  applyArchitectureEdits,
  ArchitectureEditError,
  validateArchitecture,
  type ArchitectureEdit,
  type ArchitectureIR,
  type ValidateOptions,
  type Finding,
} from "@atlas/domain";

export type Draft = {
  baseVersion: number;
  base: ArchitectureIR;
  steps: { label: string; edits: ArchitectureEdit[] }[];
  cursor: number;
  /** Same requirement facts and rule settings the API validates with, so local findings match the server's. */
  validation: ValidateOptions;
};

export type DraftView = {
  ir: ArchitectureIR;
  edits: ArchitectureEdit[];
  findings: Finding[];
  generatable: boolean;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
};

export const createDraft = (
  baseVersion: number,
  base: ArchitectureIR,
  validation: ValidateOptions = {},
): Draft => ({
  baseVersion,
  base,
  steps: [],
  cursor: 0,
  validation,
});

const CTX = (d: Draft) => ({
  userId: "you",
  at: new Date(0),
  version: d.baseVersion + 1,
  validation: d.validation,
});

/** Collapses repeated moves of the same resource so a long drag session saves as one position per resource. */
export function compact(edits: ArchitectureEdit[]): ArchitectureEdit[] {
  const lastMove = new Map<string, number>();
  edits.forEach((e, i) => {
    if (e.op === "move") lastMove.set(e.resourceId, i);
  });
  return edits.filter((e, i) => e.op !== "move" || lastMove.get(e.resourceId) === i);
}

export function view(d: Draft): DraftView {
  const edits = compact(d.steps.slice(0, d.cursor).flatMap((s) => s.edits));
  const ir = edits.length ? applyArchitectureEdits(d.base, edits, CTX(d)).ir : d.base;
  const v = validateArchitecture(ir, d.validation);
  return {
    ir,
    edits,
    findings: v.findings,
    generatable: v.generatable,
    dirty: d.cursor > 0,
    canUndo: d.cursor > 0,
    canRedo: d.cursor < d.steps.length,
    undoLabel: d.steps[d.cursor - 1]?.label,
    redoLabel: d.steps[d.cursor]?.label,
  };
}

/** Adds a batch if the domain accepts it; returns the error message otherwise and leaves the draft unchanged. */
export function push(d: Draft, label: string, edits: ArchitectureEdit[]): { draft: Draft; error?: string } {
  if (!edits.length) return { draft: d };
  const next: Draft = {
    ...d,
    steps: [...d.steps.slice(0, d.cursor), { label, edits }],
    cursor: d.cursor + 1,
  };
  try {
    view(next);
    return { draft: next };
  } catch (e) {
    if (e instanceof ArchitectureEditError) return { draft: d, error: e.message };
    throw e;
  }
}

export const undo = (d: Draft): Draft => (d.cursor > 0 ? { ...d, cursor: d.cursor - 1 } : d);
export const redo = (d: Draft): Draft => (d.cursor < d.steps.length ? { ...d, cursor: d.cursor + 1 } : d);
