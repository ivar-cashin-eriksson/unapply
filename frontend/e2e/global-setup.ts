import { spawnSync } from 'node:child_process'
import path from 'node:path'

// Outside CI the API starts with `uv run --no-sync`, so it runs whatever is in .venv.
// This stops the run when .venv no longer matches uv.lock, instead of testing stale code.
// `uv sync --check` only checks: it never rewrites anything, unapply.exe included.
export default function globalSetup(): void {
  if (process.env.CI) return
  const root = path.resolve(process.cwd(), '..')
  const result = spawnSync('uv', ['sync', '--check'], { cwd: root, encoding: 'utf8' })
  if (result.error || result.status !== 0) {
    const detail = (result.error?.message ?? `${result.stdout}${result.stderr}`).trim()
    throw new Error(
      `The Python environment (.venv) doesn't match uv.lock, and the e2e API runs it ` +
        `as it is. Run \`uv sync\` (with no dev API server running), then try again.\n${detail}`,
    )
  }
}
