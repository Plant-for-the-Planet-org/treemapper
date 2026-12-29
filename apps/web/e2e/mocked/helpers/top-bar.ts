import type { Page } from '@playwright/test'

// The top bar has no landmark of its own. Scoped to `main` because the
// sidebar has entries with the same names (Bulk Upload, Data Explorer).
export const topBarButton = (page: Page, name: string) =>
  page.getByRole('main').getByRole('button', { name, exact: true })
