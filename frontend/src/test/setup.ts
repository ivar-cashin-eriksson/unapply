// Shared set-up for the component tests: jest-dom matchers, a clean DOM and mocks
// after each test, and the browser APIs jsdom lacks that Radix UI uses.
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// findBy and waitFor wait up to 1 s by default; with every test file running at
// once, a page that renders a long list can take longer, and tests then fail at
// random. A failing test still fails, just later.
configure({ asyncUtilTimeout: 4000 })

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  // Who is signed in is kept in local storage; each test starts signed out.
  window.localStorage.clear()
})

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver

// Radix Select uses pointer capture and scrollIntoView, which jsdom doesn't have.
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}

window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia
