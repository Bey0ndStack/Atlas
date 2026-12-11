/** The parts of a finding that decide whether a stored result still matches today's rules. */
export type FindingIdentity = { id: string; ruleVersion?: number; blocking: boolean };

const key = (f: FindingIdentity) => `${f.id}@${f.ruleVersion ?? 1}:${f.blocking}`;

/**
 * VAL-08: findings stored when a version was saved can differ from today's (new or changed rules, new requirement
 * facts, organization rule settings). The comparison ignores order and looks at each finding's id, rule version and
 * blocking flag, so a rule that was upgraded or disabled, or a finding that became blocking, marks the stored
 * result as stale. The UI shows current findings and a banner when this returns true.
 */
export function storedFindingsStale(stored: FindingIdentity[], current: FindingIdentity[]): boolean {
  const signature = (list: FindingIdentity[]) => list.map(key).sort().join("|");
  return signature(stored) !== signature(current);
}
