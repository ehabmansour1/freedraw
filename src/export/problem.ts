import type { Bi } from '@/engine/types';

/** Why a file could not be opened. */

export type ImportProblem = 'unsupported' | 'empty' | 'newer' | 'too_large';

export class ImportError extends Error {
  constructor(
    readonly problem: ImportProblem,
    /** Says more than the kind of problem does. Show it instead of the general message. */
    readonly detail?: Bi,
  ) {
    super(problem);
    this.name = 'ImportError';
  }
}
