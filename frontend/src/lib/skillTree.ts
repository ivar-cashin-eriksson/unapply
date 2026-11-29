/** A skill placed in the hierarchy: under each parent it has in the list. */
export interface SkillNode<T> {
  skill: T
  /** Its position in the original list, so edits go to the right item. */
  index: number
  children: SkillNode<T>[]
}

/**
 * Arrange skills by the parents the API names (`SkillEdit.parents`).
 *
 * The taxonomy is a graph, not a tree: a skill with several parents in the list is
 * placed under each of them, and only skills with none are at the top. Parents not
 * in the list are ignored, so their subskills stay at the top. A cycle can't come
 * from the API (the taxonomy is checked to have none); a skill is never placed
 * under itself all the same.
 */
export function skillTree<T extends { name: string; parents?: string[] }>(skills: T[]): SkillNode<T>[] {
  const names = new Set(skills.map((s) => s.name))
  const parentsOf = (s: T) => (s.parents ?? []).filter((p) => p !== s.name && names.has(p))
  const build = (index: number, path: ReadonlySet<string>): SkillNode<T> => {
    const skill = skills[index]
    const inside = new Set(path).add(skill.name)
    const children = skills
      .map((s, i) => [s, i] as const)
      .filter(([s]) => !inside.has(s.name) && parentsOf(s).includes(skill.name))
      .map(([, i]) => build(i, inside))
    return { skill, index, children }
  }
  return skills.flatMap((s, i) => (parentsOf(s).length ? [] : [build(i, new Set())]))
}

/** Every skill in the nodes and below them, once each, in the order first met. */
export function treeSkills<T>(nodes: SkillNode<T>[]): T[] {
  const seen = new Map<number, T>()
  const walk = (n: SkillNode<T>) => {
    if (!seen.has(n.index)) seen.set(n.index, n.skill)
    n.children.forEach(walk)
  }
  nodes.forEach(walk)
  return [...seen.values()]
}
