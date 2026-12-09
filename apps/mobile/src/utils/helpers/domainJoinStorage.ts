import AsyncStorage from '@react-native-async-storage/async-storage'

// Domain-join offers the user turned down with "Not now", so the popup does not
// open on its own again. Kept per user and project, because one phone can be
// shared by several accounts. The offer stays reachable from the empty project
// list either way.
const DISMISSED_KEY = 'domain-join-dismissed'

const entryFor = (userKey: string, projectUid: string) => `${userKey}|${projectUid}`

const readAll = async (): Promise<string[]> => {
  try {
    const raw = await AsyncStorage.getItem(DISMISSED_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter(e => typeof e === 'string') : []
  } catch {
    return []
  }
}

export const isDomainJoinDismissed = async (userKey: string, projectUid: string): Promise<boolean> => {
  const all = await readAll()
  return all.includes(entryFor(userKey, projectUid))
}

export const dismissDomainJoin = async (userKey: string, projectUid: string): Promise<void> => {
  const all = await readAll()
  const entry = entryFor(userKey, projectUid)
  if (all.includes(entry)) return
  try {
    await AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify([...all, entry]))
  } catch {
    // Losing this only means the offer may open once more. Not worth surfacing.
  }
}

// Whether a /mobile/user/projects response holds a project other than the
// user's personal one. The personal project does not count as being on a team:
// the app creates it by itself while syncing data that has no project, so a
// user who only has that one may still be offered their organization's project.
export const hasTeamProject = (projects: unknown): boolean =>
  Array.isArray(projects) && projects.some((p: any) => p?.properties && p.properties.isPersonal !== true)
