import { SetMetadata } from '@nestjs/common';

export const WORKSPACE_ADMIN_EDIT_KEY = 'workspaceAdminEdit';

/**
 * Lets an owner or admin of the project's workspace through a route even when
 * their own project_member row holds a lower role (contributor or observer).
 *
 * Without a project row the guard already treats a workspace owner/admin as a
 * project admin. With a lower row it did not, so the person who runs the
 * workspace could not fix a record in one of its projects. This is opt-in per
 * route on purpose, so it widens only the routes that carry it, and the
 * membership it hands on is stamped `viaWorkspaceAdmin: true` like the
 * no-row case.
 */
export const AllowWorkspaceAdminEdit = () => SetMetadata(WORKSPACE_ADMIN_EDIT_KEY, true);
