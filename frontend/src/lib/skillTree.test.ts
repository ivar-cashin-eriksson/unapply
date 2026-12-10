import { describe, expect, it } from 'vitest'

import { skillTree, treeSkills } from '@/lib/skillTree'

const skill = (name: string, parents: string[] = []) => ({ name, parents })
const shape = (nodes: ReturnType<typeof skillTree<{ name: string }>>): unknown =>
  nodes.map((n) => (n.children.length ? { [n.skill.name]: shape(n.children) } : n.skill.name))

describe('skillTree', () => {
  it('places a skill under every parent in the list', () => {
    const skills = [
      skill('deep learning', ['machine learning']),
      skill('machine learning'),
      skill('python'),
      skill('pytorch', ['deep learning', 'python']),
      skill('sql'),
    ]
    const tree = skillTree(skills)
    expect(shape(tree)).toEqual([
      { 'machine learning': [{ 'deep learning': ['pytorch'] }] },
      { python: ['pytorch'] },
      'sql',
    ])
    // Indexes point into the original list.
    expect(tree[1].children[0].index).toBe(3)
    // Counted once, though shown twice.
    expect(treeSkills(tree).map((s) => s.name)).toEqual([
      'machine learning',
      'deep learning',
      'pytorch',
      'python',
      'sql',
    ])
  })

  it('keeps a skill at the top when its parents are not in the list', () => {
    expect(shape(skillTree([skill('pytorch', ['python']), skill('sql', ['sql'])]))).toEqual(['pytorch', 'sql'])
  })

  it('never loops, even on a cycle', () => {
    const tree = skillTree([skill('a'), skill('b', ['a', 'c']), skill('c', ['b'])])
    expect(shape(tree)).toEqual([{ a: [{ b: ['c'] }] }])
  })
})
