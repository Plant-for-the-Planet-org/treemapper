import { dateInputToISO } from '@/lib/localDate';

/** A row of the uploaded file, keyed by the column names of our template. */
export type BulkRow = Record<string, any>;

export interface RowSpecies {
  name: string;
  count: number;
}

/**
 * Key of the id a row gets when its file is read. The server saves the row
 * under this id, so however often the row is sent (Retry, or Back and Continue),
 * it is stored once.
 */
export const ROW_ID = '__rowId';

export function newRowId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `inv_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The number in a cell, or null when it is anything but a plain number.
 *
 * parseFloat reads as far as it can and drops the rest without a word:
 * "40,7128" becomes 40 and "2,5" becomes 2.
 */
export function plainNumber(value: unknown): number | null {
  const text = String(value ?? '').trim();
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/** A number of trees: whole and at least 1. Null for anything else. */
export function treeCount(value: unknown): number | null {
  const number = plainNumber(value);
  return number !== null && Number.isInteger(number) && number > 0 ? number : null;
}

export const totalTrees = (species: RowSpecies[]): number =>
  species.reduce((sum, s) => sum + (Number(s.count) || 0), 0);

/**
 * The species of a row with a number of trees each. Several species share the
 * total evenly at first, and the person can change that on the next screen. A
 * total that cannot be read gives 0, which the validation then reports.
 */
export function parseSpecies(text: unknown, treesPlanted: unknown, type: string): RowSpecies[] {
  const names = String(text ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .split(',')
    .map((name) => name.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
  if (names.length === 0) return [];
  if (type === 'single') return [{ name: names[0], count: 1 }];

  const isBlank = String(treesPlanted ?? '').trim() === '';
  const total = isBlank ? 1 : (treeCount(treesPlanted) ?? 0);
  const share = Math.floor(total / names.length);
  const rest = total % names.length;
  return names.map((name, i) => ({ name, count: share + (i < rest ? 1 : 0) }));
}

/**
 * The species of a row after its type was changed. Single keeps the first one,
 * with one tree. Multi brings back every species and all the trees of the file,
 * and keeps a name that was corrected on the screen.
 */
export function speciesForType(row: BulkRow, rowInFile: BulkRow, type: string): RowSpecies[] {
  const shown: RowSpecies[] = row['SPECIES_DATA'] ?? [];
  const name = shown[0]?.name ?? '';
  if (type === 'single') return [{ name, count: 1 }];
  if (shown.length > 1 || (shown.length === 1 && row['TYPE'] !== 'single')) return shown;

  const [first, ...others] = parseSpecies(rowInFile['SPECIES'], rowInFile['TREES PLANTED'], type);
  if (!first) return [{ name, count: treeCount(rowInFile['TREES PLANTED']) ?? 1 }];
  return [{ ...first, name: name || first.name }, ...others];
}

function toPoint(latitude: unknown, longitude: unknown) {
  const lat = plainNumber(latitude);
  const lng = plainNumber(longitude);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { type: 'Point', coordinates: [lng, lat] };
}

/** DD/MM/YYYY as the timestamp the dashboard stores for a picked day. */
function dayFirstToISO(text: unknown): string {
  const [day, month, year] = String(text ?? '').trim().split('/');
  return dateInputToISO(`${year}-${month}-${day}`);
}

/** What is sent for one validated row. */
export function toBulkPayload(row: BulkRow, target: { projectId: string; siteId?: string | null }) {
  const species: RowSpecies[] = row['SPECIES_DATA'];
  const height = plainNumber(row['AVERAGE PLANT HEIGHT']);
  const width = plainNumber(row['AVERAGE PLANT DIAMETER']);
  const elevation = plainNumber(row['ELEVATION']);
  const people = plainNumber(row['NUMBER OF PEOPLE INVOLVED']);

  return {
    clientId: row[ROW_ID] as string,
    type: row['TYPE'] === 'single' ? 'single-tree-registration' : 'multi-tree-registration',
    plantProject: target.projectId,
    ...(target.siteId && { plantProjectSite: target.siteId }),
    interventionStartDate: dayFirstToISO(row['PLANTATION START DATE']),
    interventionEndDate: dayFirstToISO(row['PLANTATION END DATE']),
    geometry: toPoint(row['LATITUDE'], row['LONGITUDE']),
    treesPlanted: totalTrees(species),
    species: species.map((s) => ({ speciesName: s.name, isUnknown: true, otherSpeciesName: s.name, count: s.count })),
    height,
    width,
    altitude: elevation,
    tag: row['TAG'],
    description: row['COMMENT'],
    metadata: {
      locationName: row['LOCATION NAME'],
      id: row['ID'],
      designation: row['DESIGNATION'],
      averageHeight: height,
      averageWidth: width,
      tag: row['TAG'],
      ...(elevation !== null && { elevation }),
      ...(people !== null && { numberOfPeople: people }),
      // The name of a person, so only for owners and admins.
      ...(row['PERSON NAME'] && { private: { personName: row['PERSON NAME'] } }),
    },
  };
}
