// Join by email domain, client side. The server decides who is offered what
// (GET /domain-join/match); this file only holds the shape of an offer and what
// the browser remembers about it.

export interface DomainJoinMatch {
  projectUid: string
  projectName: string
  projectImage: string | null
  projectDescription: string | null
  workspaceUid: string
  workspaceName: string
  domain: string
  memberCount: number
}

// "Not now" on the dashboard banner. Kept per user and per project, so another
// account in the same browser, or a different project later, still gets asked.
const dismissKey = (userKey: string, projectUid: string) => `domainJoin:dismissed:${userKey}:${projectUid}`

// Most users are never offered anything. Once the server has said so, the
// banner stops asking for the rest of the browser session.
const noMatchKey = (userKey: string) => `domainJoin:none:${userKey}`

function read(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key)
  } catch {
    // Private mode or blocked storage: behave as if nothing was saved.
    return null
  }
}

function write(storage: () => Storage, key: string, value: string) {
  try {
    storage().setItem(key, value)
  } catch {
    // Nothing to do; the worst case is being asked again.
  }
}

export const isDomainJoinDismissed = (userKey: string, projectUid: string) =>
  read(() => localStorage, dismissKey(userKey, projectUid)) === '1'

export const dismissDomainJoin = (userKey: string, projectUid: string) =>
  write(() => localStorage, dismissKey(userKey, projectUid), '1')

export const hadNoDomainJoinMatch = (userKey: string) =>
  read(() => sessionStorage, noMatchKey(userKey)) === '1'

export const rememberNoDomainJoinMatch = (userKey: string) =>
  write(() => sessionStorage, noMatchKey(userKey), '1')
