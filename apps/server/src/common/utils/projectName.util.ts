export function createProjectTitle(name) {
  // Capitalize the first letter and make the rest lowercase
  const formattedName = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  return `${formattedName}'s personal project`;
}


// Simple function to remove duplicates based on scientificSpeciesId
export function removeDuplicatesByScientificSpeciesId(array: any[]) {
  const seen = new Set();
  const uniqueRecords: any[] = [];

  array.forEach((record) => {
    const scientificSpeciesId = record.scientificSpecies;

    if (!seen.has(scientificSpeciesId)) {
      seen.add(scientificSpeciesId);
      uniqueRecords.push(record);
    }
  });

  return uniqueRecords;
}

// If you want to see what duplicates were removed:
function removeDuplicatesWithDetails(array) {
  const seen = new Set();
  const uniqueRecords: any[] = [];
  const duplicates: { index: number; scientificSpeciesId: any; aliases: any; originalId: any }[] = [];

  array.forEach((record, index) => {
    const scientificSpeciesId = record.scientificSpeciesId;

    if (seen.has(scientificSpeciesId)) {
      duplicates.push({
        index,
        scientificSpeciesId,
        aliases: record.aliases,
        originalId: record.metadata?.originalId
      });
    } else {
      seen.add(scientificSpeciesId);
      uniqueRecords.push(record);
    }
  });

  return { uniqueRecords, duplicates };
}