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
  })
})
