import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { SkillSearch } from '@/components/SkillSearch'

const SKILLS = ['sql', 'python', 'pytorch', 'time series forecasting', 'demand forecasting', 'graphql']

describe('SkillSearch', () => {
  function setup() {
    const onPick = vi.fn()
    const user = userEvent.setup()
    render(<SkillSearch label="Skills in the ad" skills={SKILLS} onPick={onPick} />)
    return { onPick, user, field: screen.getByRole('combobox', { name: 'Skills in the ad' }) }
  }

  it('lists only the matches once you type, and picks one by clicking', async () => {
    const { onPick, user, field } = setup()
    await user.click(field)
    expect(field).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryAllByRole('option')).toHaveLength(0)

    await user.type(field, 'fore')
    expect(field).toHaveAttribute('aria-expanded', 'true')
    const list = screen.getByRole('listbox')
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'demand forecasting',
      'time series forecasting',
    ])
    await user.click(screen.getByRole('option', { name: 'time series forecasting' }))
    expect(onPick).toHaveBeenCalledWith('time series forecasting')
    expect(field).toHaveValue('')
    expect(field).toHaveFocus()
  })

  it('works with the keyboard: arrows move, Enter picks, Escape closes', async () => {
    const { onPick, user, field } = setup()
    await user.type(field, 'py')
    expect(screen.getByRole('option', { name: 'python' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowDown}')
    const pytorch = screen.getByRole('option', { name: 'pytorch' })
    expect(pytorch).toHaveAttribute('aria-selected', 'true')
    expect(field).toHaveAttribute('aria-activedescendant', pytorch.id)
    // It wraps around at either end.
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { name: 'python' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowUp}{Enter}')
    expect(onPick).toHaveBeenLastCalledWith('pytorch')

    await user.type(field, 'sq')
    await user.keyboard('{Escape}')
    expect(field).toHaveAttribute('aria-expanded', 'false')
    expect(field).toHaveValue('sq')
    // Enter with the list closed picks nothing; a second Escape clears the field.
    await user.keyboard('{Enter}{Escape}')
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(field).toHaveValue('')
  })

  it('says so when no skill matches', async () => {
    const { onPick, user, field } = setup()
    await user.type(field, 'cobol{Enter}')
    expect(screen.getByText('No skill matches “cobol”.')).toBeInTheDocument()
    expect(onPick).not.toHaveBeenCalled()
    expect(screen.queryByRole('option')).toBeNull()
  })

  it('offers what was typed as a last choice when allowed', async () => {
    const onPick = vi.fn()
    const user = userEvent.setup()
    render(<SkillSearch label="Add a skill" skills={SKILLS} onPick={onPick} allowNew />)
    const field = screen.getByRole('combobox', { name: 'Add a skill' })

    await user.type(field, 'cobol')
    expect(screen.queryByText(/No skill matches/)).toBeNull()
    await user.keyboard('{Enter}')
    expect(onPick).toHaveBeenLastCalledWith('cobol')

    await user.type(field, 'py')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'python',
      'pytorch',
      'Add “py” as typed',
    ])
    await user.click(screen.getByRole('option', { name: 'Add “py” as typed' }))
    expect(onPick).toHaveBeenLastCalledWith('py')

    // A suggestion typed in full is that suggestion, whatever its case.
    await user.type(field, 'Python')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['python'])
  })

  it('suggests the closest skill for a near miss, still offering the text as typed', async () => {
    const onPick = vi.fn()
    const user = userEvent.setup()
    render(<SkillSearch label="Add a skill" skills={SKILLS} onPick={onPick} allowNew />)
    const field = screen.getByRole('combobox', { name: 'Add a skill' })

    await user.type(field, 'Py-torch')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Did you meanpytorch',
      'Add “Py-torch” as typed',
    ])
    await user.keyboard('{Enter}')
    expect(onPick).toHaveBeenLastCalledWith('pytorch')

    await user.type(field, 'pytroch')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(onPick).toHaveBeenLastCalledWith('pytroch')

    await user.type(field, 'cobol')
    expect(screen.queryByText('Did you mean')).toBeNull()
  })

  it('suggests nothing where the text cannot be added as it is', async () => {
    const { user, field } = setup()
    await user.type(field, 'pytroch')
    expect(screen.queryByRole('option')).toBeNull()
    expect(screen.getByText('No skill matches “pytroch”.')).toBeInTheDocument()
  })

  it('says why something typed cannot be added', async () => {
    const onPick = vi.fn()
    const user = userEvent.setup()
    render(
      <SkillSearch
        label="Add a skill"
        skills={SKILLS}
        onPick={onPick}
        allowNew
        unavailable={(text) => (text === 'cobol' ? 'Already there.' : null)}
      />,
    )
    await user.type(screen.getByRole('combobox', { name: 'Add a skill' }), 'cobol{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent('Already there.')
    expect(screen.queryByRole('option')).toBeNull()
    expect(onPick).not.toHaveBeenCalled()
  })

  it('holds a value: suggests only once it is edited, and offers a near miss', async () => {
    function Held() {
      const [value, setValue] = useState('python')
      return <SkillSearch label="Skill" skills={['python', 'pytorch']} value={value} onPick={setValue} />
    }
    const user = userEvent.setup()
    render(<Held />)
    const input = screen.getByRole('combobox', { name: 'Skill' })
    await user.click(input)
    expect(input).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{Escape}')
    expect(input).toHaveValue('python')

    await user.clear(input)
    await user.type(input, 'Py-torch')
    expect(screen.getByRole('option')).toHaveTextContent('Did you meanpytorch')
    await user.keyboard('{Enter}')
    expect(input).toHaveValue('pytorch')
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('is plain text when it holds a value and has no skills to suggest', async () => {
    const onPick = vi.fn()
    const user = userEvent.setup()
    render(<SkillSearch label="Skill" skills={[]} value="" onPick={onPick} />)
    const input = screen.getByRole('combobox', { name: 'Skill' })
    await user.type(input, 'a')
    expect(onPick).toHaveBeenCalledWith('a')
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })
})
