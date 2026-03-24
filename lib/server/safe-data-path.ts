import path from 'path';

/** True if `candidate` is `root` or a file/directory inside `root`. */
export function isResolvedPathInsideRoot(
  candidate: string,
  root: string
): boolean {
  const r = path.resolve(root);
  const c = path.resolve(candidate);
  if (c === r) return true;
  const prefix = r.endsWith(path.sep) ? r : `${r}${path.sep}`;
  return c.startsWith(prefix);
}
