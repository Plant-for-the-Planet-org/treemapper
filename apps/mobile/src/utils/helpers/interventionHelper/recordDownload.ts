/**
 * Two ways to fetch records without fetching all of them again. Both read the server's
 * list page by page, newest first, and both can be cut off at any page: field phones
 * lose their signal. What they still have to do is therefore kept in the app state.
 */

export const RECORDS_PER_PAGE = 6

/** A project whose records this phone does not have yet. `page` is the next one to read. */
export interface ProjectToFetch {
  id: string
  page: number
}

interface PageAnswer {
  success: boolean
  response?: any
}

interface Storage {
  /** Whether this record was downloaded before. */
  isStored: (id: string) => boolean
  save: (items: any[]) => Promise<void>
}

const itemsOf = ({ success, response }: PageAnswer): any[] | null => {
  const items = response?.data?.items
  return success && Array.isArray(items) ? items : null
}

/**
 * Reads what is new on top of the list, up to the first record the phone knows.
 *
 * `unfinished` are the records an earlier scan stored before it was cut off. They are
 * known as well, but what is right below them was never read, so the scan goes past
 * them. True once there is no gap left.
 */
export const scanNewest = async (
  unfinished: string[],
  { getPage, isStored, save, onUnfinished }: Storage & {
    getPage: (page: number) => Promise<PageAnswer>
    onUnfinished: (ids: string[]) => void
  },
): Promise<boolean> => {
  const passed = new Set(unfinished)
  for (let page = 1; ; page += 1) {
    const items = itemsOf(await getPage(page))
    if (!items) return false
    const known = items.findIndex((item) => isStored(item.id) && !passed.has(item.id))
    const fresh = known === -1 ? items : items.slice(0, known)
    const isLast = known !== -1 || items.length < RECORDS_PER_PAGE
    if (!isLast) {
      // Noted before they are stored, in case the app is closed in between.
      fresh.forEach((item) => passed.add(item.id))
      onUnfinished([...passed])
    }
    await save(fresh)
    if (isLast) {
      if (passed.size > 0) onUnfinished([])
      return true
    }
  }
}

/**
 * Reads all records of one project, and goes on where the last try stopped.
 *
 * 'later': no answer, or no longer wanted. 'unsupported': the server is older than the
 * filter and sent the records of all projects.
 */
export const downloadProject = async (
  project: ProjectToFetch,
  { getPage, isStored, save, isWanted, onPage }: Storage & {
    getPage: (page: number, projectId: string) => Promise<PageAnswer>
    isWanted: () => boolean
    onPage: (next: number) => void
  },
): Promise<'done' | 'later' | 'unsupported'> => {
  // One page back: records deleted since then move the others up, past the place
  // where we stopped. If that page is not the one we know, start over.
  let page = Math.max(project.page - 1, 1)
  let isResuming = page > 1
  while (true) {
    const answer = await getPage(page, project.id)
    const items = itemsOf(answer)
    if (!items || !isWanted()) return 'later'
    if (answer.response.data.project !== project.id) return 'unsupported'
    if (isResuming && !(items.length > 0 && isStored(items[0].id))) {
      isResuming = false
      page = 1
      continue
    }
    isResuming = false
    await save(items)
    if (items.length < RECORDS_PER_PAGE) return 'done'
    page += 1
    onPage(page)
  }
}
