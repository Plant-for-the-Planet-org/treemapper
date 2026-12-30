import { booleanIntersects } from '@turf/turf'
import bbox from '@turf/bbox'

const boxesMeet = (a: number[], b: number[]) =>
  a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]

// Ids of the features that overlap or touch the given one, by their real
// shapes. The `coords` of a record cannot answer this: it is only the first
// corner of the polygon, and it is empty for a record drawn on this phone.
export const findTouchingIds = (id: string, features: any[]): string[] => {
  const target = features.find(el => el?.properties?.id === id)
  if (!target?.geometry) return []
  const targetBox = bbox(target)

  return features
    .filter(el => {
      if (!el?.geometry || el.properties.id === id) return false
      try {
        // The boxes are cheap to compare and rule out nearly everything.
        return boxesMeet(targetBox, bbox(el)) && booleanIntersects(target, el)
      } catch {
        // One broken shape must not cost the user the other ones.
        return false
      }
    })
    .map(el => el.properties.id)
}
