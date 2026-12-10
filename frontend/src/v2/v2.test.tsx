import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderApp } from '@/test/render'

describe('the new UI (/v2)', () => {
  it('leads a new candidate from the start page through setup to Home', async () => {
    const { user, location } = renderApp('/v2')
    await user.click(await screen.findByRole('link', { name: /create an account/i }))
    expect(location()).toBe('/v2/candidate/setup/account')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    await user.click(screen.getByRole('button', { name: /build my profile/i }))
    await user.click(screen.getByRole('button', { name: /approve profile/i }))
    await user.click(screen.getByRole('button', { name: /skip for now/i }))
    expect(location()).toBe('/v2/candidate')
    expect(await screen.findByRole('heading', { name: 'Your turn' })).toBeInTheDocument()
  })

  it('shows the jobs waiting for the candidate on Home', async () => {
    renderApp('/v2/candidate')
    expect(await screen.findByRole('link', { name: /reply/i })).toHaveAttribute('href', '/v2/candidate/jobs/northwind-analytics-engineer')
    expect(screen.getByRole('link', { name: /write it/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /prepare/i })).toBeInTheDocument()
  })

  it('lets a candidate opt in to a job from Find jobs', async () => {
    const { user } = renderApp('/v2/candidate/jobs?tab=find')
    const [first] = await screen.findAllByRole('button', { name: 'Opt in' })
    await user.click(first)
    expect(screen.getByRole('button', { name: /opted in/i })).toBeInTheDocument()
  })

  it('shows what a filled job asked for that the candidate lacked', async () => {
    renderApp('/v2/candidate/jobs/oresund-data-engineer')
    expect(await screen.findByRole('heading', { name: /didn't have/i })).toBeInTheDocument()
  })

  it('renders every page without crashing', async () => {
    for (const path of ['/v2/candidate/grow', '/v2/candidate/profile', '/v2/components']) {
      const { unmount } = renderApp(path)
      expect((await screen.findAllByRole('heading', { level: 1 })).length).toBeGreaterThan(0)
      unmount()
    }
  })
})
