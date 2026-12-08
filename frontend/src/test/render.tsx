import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'

import { AppRoutes } from '@/App'

/** Records where the app is, for tests that check navigation. */
function LocationProbe({ onChange }: { onChange: (path: string, search: string) => void }) {
  const { pathname, search } = useLocation()
  useEffect(() => onChange(pathname, search), [onChange, pathname, search])
  return null
}

/** Render the whole app at `path`, with a user to act and where the app is now (path, and query string). */
export function renderApp(path: string) {
  const user = userEvent.setup()
  let current = path
  let query = ''
  const onChange = (p: string, search: string) => {
    current = p
    query = search
  }
  const element = (
    <>
      <AppRoutes />
      <LocationProbe onChange={onChange} />
    </>
  )
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [path] })
  const result = render(<RouterProvider router={router} />)
  return { user, ...result, location: () => current, queryString: () => query }
}
