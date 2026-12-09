import React from 'react'
import { RealmProvider as Provider } from '@realm/react'
import schema from './schema'
import { runRealmMigrations } from './migrations'
import Realm from 'realm'
// 29: unchanged from production (3.0.7). This release adds no Realm object
// or field, so phones open their file as it is and no migration runs. Raise
// this only together with a schema change, and only ever upward.
const schemaVersion = 29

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