import React from 'react'
import { RealmProvider as Provider } from '@realm/react'
import schema from './schema'
import { runRealmMigrations } from './migrations'
import Realm from 'realm'
// 33: Patrol, PatrolPoint, PatrolPhoto and ProjectSite.grid. Added on this
// branch as 30 and 31, but earlier feature builds had already used 30, 31 and
// 32 for different schemas (see migrations.ts), and a device that ran one of
// those cannot open this file at 30 or 31: Realm refuses a version lower than
// the one on disk, and a same number with a different schema. Only ever move
// this number up, and past every number any build has shipped with.
const schemaVersion = 33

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