import { StyleSheet, View } from 'react-native';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { GeoJSONSource, Layer, Marker } from '@maplibre/maplibre-react-native';
import { Colors } from 'src/utils/constants';
import MapPin from 'assets/images/svg/MapPin.svg'
import * as turf from '@turf/turf';
import { Feature } from '@turf/helpers';
import { useToast } from 'react-native-toast-notifications';
import useLocationPermission, { subscribeToLiveFixes } from 'src/hooks/useLocationPermission';
import { judgeTrackFix, TrackFix } from 'src/gps/trackFilter';


interface Coordinates {
  heading?: number;
  course?: number;
  speed?: number;
  latitude: number;
  longitude: number;
  accuracy?: number;
  altitude?: number;
}

export interface Location {
  coords: Coordinates;
  timestamp?: number;
}

// What the walk kept and dropped, for the record saved with the boundary.
// Covers this session only: a route restored after a crash has no readings.
export interface TrackStats {
  kept: number
  skipped: number
  // Accuracy of each kept reading, in metres.
  accuracies: number[]
  mocked: boolean
}

interface Props {
  isPaused: boolean
  startCoord: number[]
  handleCompletePress: boolean
  handleTrackComplete: (e: Feature, stats: TrackStats) => void
  handleInvalidArea: () => void
  isSatellite: boolean
  // Route recovered from a killed session, as [lng, lat] pairs. Walking is
  // resumed from its last point instead of from the starting corner.
  initialCoordinates?: number[][]
  // Reports the walked route so the parent can save it. `force` asks for an
  // immediate save, bypassing the parent's throttle.
  onPathChange?: (path: number[][], force?: boolean) => void
  // True while readings are arriving but too weak to keep, so the screen can
  // say so instead of leaving the user to wonder why the line stopped.
  onGpsWeakChange?: (weak: boolean) => void
}

// Weak readings in a row before the screen is told. One or two are normal
// under a single tree; a run means the line has stopped growing.
const WEAK_RUN = 3

const toLocations = (coords: number[][]): Location[] =>
  coords.map(c => ({ coords: { longitude: c[0], latitude: c[1] } }))

const toLngLat = (points: Location[]): number[][] =>
  points.map(p => [p.coords.longitude, p.coords.latitude])


const BUFFER_SIZE = 3; // Number of points to collect before simplification
const EPSILON = 0.00001; // Simplification tolerance - adjust based on your needs

const calculatePerpendicularDistance = (
  point: Location,
  lineStart: Location,
  lineEnd: Location
): number => {
  const numerator = Math.abs(
    (lineEnd.coords.longitude - lineStart.coords.longitude) * (lineStart.coords.latitude - point.coords.latitude) -
    (lineStart.coords.longitude - point.coords.longitude) * (lineEnd.coords.latitude - lineStart.coords.latitude)
  );

  const denominator = Math.sqrt(
    Math.pow(lineEnd.coords.longitude - lineStart.coords.longitude, 2) +
    Math.pow(lineEnd.coords.latitude - lineStart.coords.latitude, 2)
  );

  return numerator / denominator;
};

const simplifyPath = (points: Location[], epsilon: number): Location[] => {
  if (points.length <= 2) {
    return points;
  }

  let maxDistance = 0;
  let maxDistanceIndex = 0;
  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];



  // Find the point with the maximum perpendicular distance
  for (let i = 1; i < points.length - 1; i++) {
    const distance = calculatePerpendicularDistance(points[i], firstPoint, lastPoint);
    if (distance > maxDistance) {
      maxDistance = distance;
      maxDistanceIndex = i;
    }
  }

  if (maxDistance > epsilon) {
    const firstHalf = simplifyPath(points.slice(0, maxDistanceIndex + 1), epsilon);
    const secondHalf = simplifyPath(points.slice(maxDistanceIndex), epsilon);
    return firstHalf.slice(0, -1).concat(secondHalf);
  }

  return [firstPoint, lastPoint];
};

const PolygonTracker: React.FC<Props> = ({ startCoord, isPaused, handleCompletePress, handleTrackComplete, isSatellite, handleInvalidArea, initialCoordinates, onPathChange, onGpsWeakChange }) => {
  // Hold the shared GPS watch for the whole walk. The locate button, which was
  // the only thing holding it on this screen, is hidden while walking, so the
  // watch used to stop and the header tile froze on its last value.
  useLocationPermission({ track: true })
  const restored = useRef<Location[]>(toLocations(initialCoordinates ?? [])).current
  const [simplifiedCoordinates, setSimplifiedCoordinates] = useState<Location[]>(restored);
  const coordinatesBuffer = useRef<Location[]>([]);
  // The last point the line kept, which every new reading is judged against.
  const lastKeptRef = useRef<TrackFix | null>(null)
  const statsRef = useRef<TrackStats>({ kept: 0, skipped: 0, accuracies: [], mocked: false })
  const weakRunRef = useRef(0)
  const [weak, setWeak] = useState(false)
  const toast = useToast()
  const [finalGeoJSON, setFinalGeoJSON] = useState(null)
  useEffect(() => {
    // A restored route already contains the starting corner and everything
    // walked after it. Re-seeding from startCoord here would draw a line
    // straight back to corner A, so the buffer continues from the last point
    // that was actually recorded.
    if (restored.length > 0) {
      const last = restored[restored.length - 1]
      coordinatesBuffer.current = [last]
      lastKeptRef.current = { lng: last.coords.longitude, lat: last.coords.latitude }
      return
    }
    if (startCoord) {
      const firstCoord: Location = {
        coords: {
          latitude: startCoord[1],
          longitude: startCoord[0],
        }
      }
      coordinatesBuffer.current.push(firstCoord);
      lastKeptRef.current = { lng: startCoord[0], lat: startCoord[1] }
    }
  }, [startCoord])

  // Hand the route to the parent as it grows so a crash mid-walk costs seconds,
  // not the whole perimeter. Pausing and leaving the screen force a save.
  useEffect(() => {
    if (onPathChange) {
      onPathChange(toLngLat(simplifiedCoordinates), isPaused)
    }
  }, [simplifiedCoordinates, isPaused])

  const latestPathRef = useRef<Location[]>(simplifiedCoordinates)
  latestPathRef.current = simplifiedCoordinates
  useEffect(() => {
    return () => {
      if (onPathChange) {
        onPathChange(toLngLat(latestPathRef.current), true)
      }
    }
  }, [])

  const processBuffer = useCallback(() => {
    if (coordinatesBuffer.current.length >= BUFFER_SIZE) {
      const simplified = simplifyPath(coordinatesBuffer.current, EPSILON);
      setSimplifiedCoordinates(prev => {
        // Keep the last point to ensure continuity
        const newPoints = prev.length > 0
          ? simplified.slice(1) // Remove first point to avoid duplication
          : simplified;
        return [...prev, ...newPoints];
      });
      // Keep the last point in buffer for continuity
      coordinatesBuffer.current = [coordinatesBuffer.current[coordinatesBuffer.current.length - 1]];
    }
  }, []);

  // Every live reading, filtered before it can touch the line.
  //
  // This used to take Maplibre's own position stream and keep every reading,
  // a second after it arrived. Nothing was refused, so canopy put 30-50 m
  // spikes in the boundary and standing still drew a scribble, both of which
  // went straight into the area in hectares. The delay also let a reading
  // land after Pause had been pressed. The readings now come from the same
  // shared watch as the header tile and the saved points, through the
  // filter in src/gps/trackFilter.ts.
  const recording = !isPaused && !handleCompletePress
  useEffect(() => {
    if (!recording) {
      weakRunRef.current = 0
      setWeak(false)
      return
    }
    return subscribeToLiveFixes(fix => {
      const next: TrackFix = {
        lng: fix.coords[0],
        lat: fix.coords[1],
        timestamp: fix.timestamp,
        accuracy: fix.accuracy,
      }
      const verdict = judgeTrackFix(lastKeptRef.current, next)
      if (verdict === 'weak') {
        statsRef.current.skipped += 1
        weakRunRef.current += 1
        if (weakRunRef.current >= WEAK_RUN) setWeak(true)
        return
      }
      // Anything past the weak check had a usable accuracy, so the signal is
      // back even if this one reading is not kept.
      weakRunRef.current = 0
      setWeak(false)
      if (verdict === 'jump') {
        statsRef.current.skipped += 1
        return
      }
      if (verdict !== 'accept') return
      lastKeptRef.current = next
      statsRef.current.kept += 1
      if (fix.accuracy != null && fix.accuracy > 0) statsRef.current.accuracies.push(fix.accuracy)
      if (fix.mocked) statsRef.current.mocked = true
      coordinatesBuffer.current.push({
        coords: { longitude: next.lng, latitude: next.lat, accuracy: fix.accuracy ?? undefined },
        timestamp: fix.timestamp,
      })
      processBuffer()
    })
  }, [recording, processBuffer]);

  useEffect(() => {
    onGpsWeakChange?.(weak)
  }, [weak])

  useEffect(() => {
    if (handleCompletePress) {
      handleComplete()
    }
  }, [handleCompletePress])


  const createGeoJSON = useCallback(() => {
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: simplifiedCoordinates.map(coord => [
              coord.coords.longitude,
              coord.coords.latitude
            ])
          }
        }
      ]
    };
  }, [simplifiedCoordinates]);


  const handleComplete = () => {
    // The last kept readings can still be waiting in the buffer for the next
    // simplification pass. Leaving them out cut off the last stretch walked,
    // and with readings now filtered that stretch can be several seconds long.
    // The buffer's first entry is the carried-over last point, already in the
    // line once the line has anything in it.
    const pending = coordinatesBuffer.current.slice(simplifiedCoordinates.length > 0 ? 1 : 0)
    const finalCoord = [...simplifiedCoordinates, ...pending].map(coord => [
      coord.coords.longitude,
      coord.coords.latitude
    ])
    const area = turf.area({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [[...finalCoord, startCoord]]
      }
    });
    if (area === 0) {
      toast.show("Not a valid area")
      handleInvalidArea()
      return;
    }
    // Convert to hectares
    const areaInHectares = area / 10000;

    // If you want to format it to 2 decimal places
    const formattedArea = areaInHectares.toFixed(2) + ' ha';
    const center = turf.center({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [[...finalCoord, startCoord]]
          }
        }
      ]
    });

    setFinalGeoJSON(
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [[...finalCoord, startCoord]]
            }
          },
          {
            type: 'Feature',
            properties: {
              area: `${formattedArea}` // Use your pre-calculated area here
            },
            geometry: center.geometry
          }
        ]
      },

    )
    handleTrackComplete({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [[...finalCoord, startCoord]]
      }
    }, { ...statsRef.current, accuracies: [...statsRef.current.accuracies] })
  }

  const renderStartingPoint = () => {
    if (!startCoord) {
      return null
    }
    return (
      <Marker lngLat={startCoord as [number, number]} id='start_cord'>
        <View style={styles.container}>
          <View style={styles.mapPinContainer}>
            <MapPin fill={Colors.NEW_PRIMARY} />
          </View>
        </View>
      </Marker>
    )
  }

  if (finalGeoJSON) {
    return (
      <GeoJSONSource
        key={'feature.properties.id'}
        id={'finalgeojson'}
        data={finalGeoJSON}>
        <Layer
          id={'poly_map_shape_fill' + 'feature.properties.id'}
          type="fill"
          style={{
            fillOpacity: 0.8,
            fillColor: Colors.NEW_PRIMARY,
          }}
        />
        <Layer
          id={'poly_map_shape_source' + 'feature.properties.id'}
          type="line"
          style={{
            lineWidth: 2,
            lineOpacity: 0.5,
            lineJoin: 'bevel',
            lineColor: Colors.NEW_PRIMARY,
          }}
        />
        <Layer
          id="distance_labels"
          type="symbol"
          style={styles.distanceLabel}
          filter={['==', '$type', 'Point']}
        />
      </GeoJSONSource>
    )
  }

  return (
    <>
      {renderStartingPoint()}
      {simplifiedCoordinates.length > 1 && <GeoJSONSource
        id="polygon_tracker"
        data={createGeoJSON()}>
        <Layer id="poly_tracker" type="line" style={{
          lineWidth: 4,
          lineColor: isSatellite ? "#fff" : Colors.PRIMARY_DARK,
        }} />
      </GeoJSONSource>}
    </>
  );
};

export default PolygonTracker;

const styles = StyleSheet.create({
  container: {
    width: 50,
    height: 100,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapPinContainer: {
    position: 'absolute',
    left: '17%',
    top: '-0.1%',
  },
  distanceLabel: {
    textField: ['get', 'area'],
    textSize: 18,
    textColor: Colors.PRIMARY_DARK,
    textHaloColor: '#FFFFFF',
    textHaloWidth: 2,
    symbolPlacement: 'point',
    textAnchor: 'center',
    textOffset: [0, 0],
    textAllowOverlap: false,
    textIgnorePlacement: false,
    textFont: ['Arial Regular'], // Changed from Ubuntu Italic to Arial Regular
  },
});