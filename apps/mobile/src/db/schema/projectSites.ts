import { ObjectSchema } from 'realm';
import { RealmSchema } from 'src/types/enum/db.enum';

export const ProjectSite: ObjectSchema = {
  name: RealmSchema.ProjectSite,
  primaryKey: 'id',
  properties: {
  id: 'string',
  name: 'string',
  description: 'string?',
  status: 'string?',
  geometry: 'string',
  // The site grid as JSON (see utils/helpers/siteGrid.ts), or null when the
  // site has no grid or it is off. Comes from the project payload's siteGrids.
  grid: 'string?',
  // Set on a site drawn on this phone. See src/sites/waitingSites.ts.
  not_uploaded: 'bool?',
  sync_error: 'string?',
  project_id: 'string?',
  user_id: 'string?',
  metadata: 'string?',
  },
};
