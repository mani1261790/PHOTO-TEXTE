import { diffWords, diffWordsWithSpace } from 'diff';

export type DiffToken = {
  value: string;
  kind: 'add' | 'remove' | 'same';
};

export interface ReadOnlyDiff {
  before: string;
  after: string;
  tokens: DiffToken[];
}

export function computeReadOnlyDiff(before: string, after: string): ReadOnlyDiff {
  // Keep whole phrases together, but never let whitespace normalization
  // move a highlight to the wrong line in the editor.
  let changes = diffWords(before, after);
  if (
    changes.filter((part) => !part.added).map((part) => part.value).join('') !== before ||
    changes.filter((part) => !part.removed).map((part) => part.value).join('') !== after
  ) {
    changes = diffWordsWithSpace(before, after);
  }
  const tokens: DiffToken[] = changes.map((part) => ({
    value: part.value,
    kind: part.added ? 'add' : part.removed ? 'remove' : 'same'
  }));

  return {
    before,
    after,
    tokens
  };
}

export function reconstructDiffSides(tokens: DiffToken[]): Pick<ReadOnlyDiff, 'before' | 'after'> {
  return tokens.reduce(
    (result, token) => {
      if (token.kind !== 'add') result.before += token.value;
      if (token.kind !== 'remove') result.after += token.value;
      return result;
    },
    { before: '', after: '' }
  );
}
