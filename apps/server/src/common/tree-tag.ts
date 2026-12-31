import { BadRequestException, ConflictException } from '@nestjs/common';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { intervention, tree } from '../database/schema';

export const MAX_TREE_TAG_LENGTH = 255;

export interface TreeTagChange {
  previousTag: string | null;
  newTag: string | null;
}

/** Trimmed tag, or null for an empty one. The mobile body is not validated by a DTO. */
export function normalizeTreeTag(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new BadRequestException('Tag must be text');
  }
  const tag = value.trim();
  if (tag.length > MAX_TREE_TAG_LENGTH) {
    throw new BadRequestException(`Tag cannot be longer than ${MAX_TREE_TAG_LENGTH} characters`);
  }
  return tag || null;
}

/**
 * Works out whether `requested` changes a tree's tag, and refuses a tag another
 * tree in the project already has (ignoring case and outer spaces).
 *
 * `undefined` means the caller did not touch the tag. Returns null when nothing
 * changes, so a tree that already shares its tag can still be remeasured.
 * The caller writes the change, in the same transaction: the lock taken here is
 * what stops two trees from claiming one tag at the same time.
 */
export async function resolveTreeTagChange(
  tx: any,
  treeId: number,
  projectId: number,
  requested: unknown,
): Promise<TreeTagChange | null> {
  if (requested === undefined) return null;
  const newTag = normalizeTreeTag(requested);

  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`tree-tag:${projectId}`}))`);

  const [current] = await tx
    .select({ tag: tree.tag })
    .from(tree)
    .where(eq(tree.id, treeId))
    .limit(1);
  const previousTag = normalizeTreeTag(current?.tag ?? null);
  if (previousTag === newTag) return null;

  if (newTag) {
    const [holder] = await tx
      .select({ hid: tree.hid })
      .from(tree)
      .innerJoin(intervention, eq(tree.interventionId, intervention.id))
      .where(
        and(
          eq(intervention.projectId, projectId),
          isNull(intervention.deletedAt),
          isNull(tree.deletedAt),
          ne(tree.id, treeId),
          sql`lower(btrim(${tree.tag})) = ${newTag.toLowerCase()}`,
        ),
      )
      .limit(1);
    if (holder) {
      throw new ConflictException({
        message: `Tag "${newTag}" is already used by tree ${holder.hid} in this project. Use a different tag.`,
        code: 'tree_tag_in_use',
      });
    }
  }

  return { previousTag, newTag };
}
