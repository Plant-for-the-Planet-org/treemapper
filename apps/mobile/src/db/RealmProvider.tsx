import React from 'react'
import { RealmProvider as Provider } from '@realm/react'
import schema from './schema'
import { runRealmMigrations } from './migrations'
import Realm from 'realm'
// 30: Patrol, PatrolPoint and PatrolPhoto added (new collections only, nothing
// to migrate).
// 31: ProjectSite.grid added (optional JSON string, nothing to migrate).
const schemaVersion = 31

const realmConfig = {
  schemaVersion: schemaVersion,
  schema: schema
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
      onMigration={(oldRealm, newRealm) => {
        runRealmMigrations({ oldRealm, newRealm });
      }}
    >
      {props.children}
    </Provider>
  );
}