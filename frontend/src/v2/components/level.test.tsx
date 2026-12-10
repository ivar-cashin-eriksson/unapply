import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import { LevelMeter, type Level } from '@/v2/components/level'
import { renderApp } from '@/test/render'

function Editable({ compact }: { compact?: boolean }) {
  const [level, setLevel] = useState<Level>(3)
  return (
    <TooltipProvider>
      <LevelMeter size={compact ? 'compact' : 'default'} self={level} onChange={setLevel} label="dbt" />
      <output>{level}</output>
    </TooltipProvider>
  )
}

describe('LevelMeter', () => {
  it('names the level and what the evidence supports', () => {
    render(
      <TooltipProvider>
        <LevelMeter self={4} estimated={3} label="Python" />
      </TooltipProvider>,
    )
    expect(screen.getByLabelText('Python level: 4 Advanced, evidence 3 Working')).toHaveTextContent('4 Advanced')
  })

  it('changes level by clicking a bar or with the arrow keys', async () => {
    const user = userEvent.setup()
    render(<Editable />)
    const group = screen.getByRole('radiogroup', { name: 'dbt level' })
    await user.click(screen.getByRole('radio', { name: '5 Expert' }))
    expect(screen.getByRole('status')).toHaveTextContent('5')
    expect(group).toHaveTextContent('5 Expert')
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(screen.getByRole('status')).toHaveTextContent('3')
  })

  it('opens the compact meter into the levels with their meanings', async () => {
    const user = userEvent.setup()
    render(<Editable compact />)
    await user.click(screen.getByRole('button', { name: /dbt level: 3 Working/ }))
    const option = await screen.findByRole('option', { name: /2 Basic/ })
    expect(option).toHaveTextContent('Has used it on small tasks with guidance')
    await user.click(option)
    expect(screen.getByRole('status')).toHaveTextContent('2')
  })

  it('keeps profile level changes waiting until confirmed', async () => {
    const { user } = renderApp('/v2/candidate/profile')
    const sql = await screen.findAllByRole('radiogroup', { name: 'SQL level' })
    expect(screen.queryByText(/changes? waiting/)).not.toBeInTheDocument()
    await user.click(sql[0].querySelector('[aria-label="3 Working"]')!)
    expect(screen.getByText(/1 change waiting/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.queryByText(/changes? waiting/)).not.toBeInTheDocument()
  })
})
