import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { LevelChip, LevelDots, LevelPicker } from '@/components/LevelChips'
import type { SkillLevel } from '@/lib/types'

function Picker({ start = null }: { start?: SkillLevel | null }) {
  const [level, setLevel] = useState<SkillLevel | null>(start)
  return (
    <>
      <LevelPicker value={level} onChange={setLevel} label="Your level in python" none="Not rated" />
      <output>{level ?? 'none'}</output>
    </>
  )
}

describe('LevelPicker', () => {
  it('shows the level as a pill and chooses another from the list', async () => {
    const user = userEvent.setup()
    render(<Picker start={2} />)
    const picker = screen.getByRole('combobox', { name: 'Your level in python' })
    expect(picker).toHaveTextContent('2 Basic')
    await user.click(picker)
    const options = screen.getAllByRole('option')
    expect(options.map((o) => within(o).getByText(/^(\d \w+|Not rated)$/).textContent)).toEqual([
      'Not rated',
      '1 Aware',
      '2 Basic',
      '3 Working',
      '4 Advanced',
      '5 Expert',
    ])
    // Each level says what it means.
    expect(screen.getByRole('option', { name: /5 Expert/ })).toHaveTextContent('Deep, recognised expertise')
    await user.click(screen.getByRole('option', { name: /4 Advanced/ }))
    expect(screen.getByRole('status')).toHaveTextContent('4')
    expect(picker).toHaveTextContent('4 Advanced')
  })

  it('clears the level', async () => {
    const user = userEvent.setup()
    render(<Picker start={3} />)
    await user.click(screen.getByRole('combobox', { name: 'Your level in python' }))
    await user.click(screen.getByRole('option', { name: 'Not rated' }))
    expect(screen.getByRole('status')).toHaveTextContent('none')
    expect(screen.getByRole('combobox', { name: 'Your level in python' })).toHaveTextContent('Not rated')
  })

  it('works with the keyboard', async () => {
    const user = userEvent.setup()
    render(<Picker start={2} />)
    screen.getByRole('combobox', { name: 'Your level in python' }).focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent('3')
  })

  it('can be disabled', () => {
    render(<LevelPicker value={3} onChange={() => {}} label="Level" disabled />)
    expect(screen.getByRole('combobox', { name: 'Level' })).toBeDisabled()
  })
})

function Dots({ start = null }: { start?: SkillLevel | null }) {
  const [level, setLevel] = useState<SkillLevel | null>(start)
  return (
    <>
      <LevelDots value={level} onChange={setLevel} label="Your level in python" none="Not rated" />
      <output>{level ?? 'none'}</output>
    </>
  )
}

describe('LevelDots', () => {
  const group = () => screen.getByRole('radiogroup', { name: 'Your level in python' })
  const dot = (name: string) => screen.getByRole('radio', { name })

  it('sets a level in one click, and clears it with another', async () => {
    const user = userEvent.setup()
    render(<Dots />)
    expect(group()).toHaveTextContent('Not rated')
    await user.click(dot('3 Working'))
    expect(screen.getByRole('status')).toHaveTextContent('3')
    expect(dot('3 Working')).toBeChecked()
    expect(group()).toHaveTextContent('3 Working')
    await user.click(dot('3 Working'))
    expect(screen.getByRole('status')).toHaveTextContent('none')
    expect(group()).toHaveTextContent('Not rated')
  })

  it('names the level under the pointer, and says what it means', async () => {
    const user = userEvent.setup()
    render(<Dots start={2} />)
    await user.hover(dot('5 Expert'))
    expect(group()).toHaveTextContent('5 Expert')
    expect(dot('5 Expert')).toHaveAttribute('title', expect.stringContaining('Deep, recognised expertise'))
    await user.unhover(dot('5 Expert'))
    expect(group()).toHaveTextContent('2 Basic')
  })

  it('is one tab stop, moved through with the arrows and chosen with Enter or Space', async () => {
    const user = userEvent.setup()
    render(<Dots start={2} />)
    await user.tab()
    expect(dot('2 Basic')).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(dot('3 Working')).toHaveFocus()
    // Moving alone changes nothing.
    expect(screen.getByRole('status')).toHaveTextContent('2')
    await user.keyboard('{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent('3')
    await user.keyboard('{ArrowLeft}{ArrowLeft} ')
    expect(screen.getByRole('status')).toHaveTextContent('1')
    await user.keyboard('{ArrowUp}')
    expect(dot('5 Expert')).toHaveFocus()
    await user.tab()
    expect(document.body).toHaveFocus()
  })

  it('can be disabled', async () => {
    const user = userEvent.setup()
    const change = vi.fn()
    render(<LevelDots value={3} onChange={change} label="Level" disabled />)
    await user.click(screen.getByRole('radio', { name: '4 Advanced' }))
    expect(change).not.toHaveBeenCalled()
    expect(screen.getByRole('radio', { name: '4 Advanced' })).toBeDisabled()
  })
})

describe('LevelChip', () => {
  it('shows a level as dots and its name, or nothing without one', () => {
    const { container, rerender } = render(<LevelChip level={4} />)
    expect(container).toHaveTextContent('4 Advanced')
    expect(container.querySelector('[title]')).toHaveAttribute('title', expect.stringContaining('Designs'))
    expect(container.querySelectorAll('.bg-primary')).toHaveLength(4)
    rerender(<LevelChip level={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows what no level means where it is given', () => {
    const { container } = render(<LevelChip level={null} none="Not rated" />)
    expect(container).toHaveTextContent('Not rated')
    expect(container.querySelectorAll('.bg-primary')).toHaveLength(0)
  })
})
