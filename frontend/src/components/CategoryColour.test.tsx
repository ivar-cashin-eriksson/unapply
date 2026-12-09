import { render, screen } from '@testing-library/react'

import { CategoryDot, CategoryHeading, CategoryKey, SkillBadge } from '@/components/CategoryColour'
import { categoryBorder, categoryColour } from '@/lib/categoryColour'
import { CATEGORIES } from '@/lib/format'

describe('category colours', () => {
  it('gives every category its own colour, and Other one more', () => {
    const dots = [...CATEGORIES.map((c) => c.value), null].map((c) => categoryColour(c).dot)
    expect(new Set(dots).size).toBe(CATEGORIES.length + 1)
  })

  it('treats a skill without a category as Other', () => {
    expect(categoryBorder(null)).toContain('border-l-4')
    render(<CategoryDot category={null} />)
    expect(document.querySelector('[data-category="other"]')).not.toBeNull()
  })

  it('writes the name next to the colour, and hides the dot from screen readers', () => {
    render(<CategoryHeading category="soft_skill" />)
    expect(screen.getByRole('heading', { name: 'Soft skill' })).toBeInTheDocument()
    expect(document.querySelector('[data-category="soft_skill"]')).toHaveAttribute('aria-hidden')
  })

  it("shows a skill with its category's dot, naming the category on hover", () => {
    render(<SkillBadge skill="sql" category="technology" />)
    const badge = screen.getByText('sql')
    expect(badge).toHaveAttribute('title', 'Technology')
    expect(badge.querySelector('[data-category="technology"]')).not.toBeNull()
  })
})

describe('CategoryKey', () => {
  it('lists each present category once, in fixed order, Other last', () => {
    render(<CategoryKey categories={[null, 'method', 'technology', 'method']} />)
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['Technology', 'Method', 'Other'])
  })

  it('renders nothing without categories', () => {
    const { container } = render(<CategoryKey categories={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
