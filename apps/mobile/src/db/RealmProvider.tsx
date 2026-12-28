import React from 'react'
import { RealmProvider as Provider } from '@realm/react'
import schema from './schema'
import { runRealmMigrations } from './migrations'
import Realm from 'realm'
// 36: sites drawn offline (ProjectSite.not_uploaded). 35: Patrol, PatrolPoint,
// PatrolPhoto and ProjectSite.grid. 30 to 34 were used by
// internal builds for other schemas, and a phone that ran one of those cannot
// open its file at the same number with a different schema, or at a lower one.
// So only ever move this number up, past every number any build has used.
const schemaVersion = 36

const onMigration = (oldRealm: Realm, newRealm: Realm) => {
  runRealmMigrations({ oldRealm, newRealm })
}

// One config for both opens. appRealm is opened here, at import, before the
// provider below ever renders, so this is the open that actually performs the
// schema upgrade. Without onMigration on it the upgrade happened with no
// migration function at all, and the backfills in migrations.ts never ran.
const realmConfig = {
  schemaVersion,
  schema,
  onMigration,
}

export const appRealm = new Realm(realmConfig)

interface Props { 
  children: React.ReactNode;
}

// Mark the props as read-only
type ReadonlyProps = Readonly<Props>;

export function RealmProvider(props: ReadonlyProps) {
  return (
    <Provider
      schema={schema}
      schemaVersion={schemaVersion}
      onMigration={onMigration}
    >
      {props.children}
    </Provider>
  );
}