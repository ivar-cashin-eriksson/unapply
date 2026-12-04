import { Badge } from '@/components/ui/badge'
import { categoryColour } from '@/lib/categoryColour'
import { categoryLabel } from '@/lib/format'
import type { SkillCategory } from '@/lib/types'
import { cn } from '@/lib/utils'

/** A small round dot in the category's colour, hidden from screen readers. */
export function CategoryDot({ category, className }: { category: SkillCategory | null; className?: string }) {
  return (
    <span
      aria-hidden
      data-category={category ?? 'other'}
      className={cn('inline-block size-2.5 shrink-0 rounded-full', categoryColour(category).dot, className)}
    />
  )
}

/**
 * A skill's name as a pill with its category's dot, the category named on hover: the
 * same pill as the job board's skills.
 */
export function SkillBadge({ skill, category }: { skill: string; category: SkillCategory | null }) {
  return (
    <Badge variant="outline" className="border-dashed" title={categoryLabel(category)}>
      <CategoryDot category={category} />
      {skill}
    </Badge>
  )
}

/** A skill's name in a list or table, after its category's dot; the category on hover. */
export function SkillName({ skill, category }: { skill: string; category: SkillCategory | null }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5" title={categoryLabel(category)}>
      <CategoryDot category={category} />
      <span className="truncate">{skill}</span>
    </span>
  )
}

/** A group's heading: the category's dot and name. */
export function CategoryHeading({ category }: { category: SkillCategory | null }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
      <CategoryDot category={category} />
      {categoryLabel(category)}
    </h3>
  )
}
