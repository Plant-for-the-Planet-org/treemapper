import React from 'react'
import { Layer, UserLocation, useCurrentPosition } from '@maplibre/maplibre-react-native'

// Same colour as Maplibre's own puck, so the dot looks as it always has.
const PUCK_BLUE = '#33B5E5'

// Maplibre's world is 512 points wide at zoom 0. One point therefore covers
// this many metres at the equator at zoom 0, and half as many per zoom level.
const METRES_PER_POINT_Z0 = 40075016.686 / 512

// Circle radius in points for an accuracy in metres, at any zoom. Between two
// stops an exponential base-2 interpolation is a pure 2^zoom curve, so these
// two stops give the true size at every zoom in between, not an estimate.
const accuracyRadius = (accuracyM: number, latitude: number) => {
  const metresPerPoint = METRES_PER_POINT_Z0 * Math.max(0.01, Math.cos((latitude * Math.PI) / 180))
  const atZoom0 = accuracyM / metresPerPoint
  return ['interpolate', ['exponential', 2], ['zoom'], 0, atZoom0, 22, atZoom0 * 2 ** 22]
}

interface Props {
  heading?: boolean
  minDisplacement?: number
}

/**
 * Maplibre's blue dot, with an accuracy circle drawn to scale.
 *
 * `<UserLocation accuracy />` draws its circle as 100 points per metre at
 * zoom 22, whatever the latitude. The true figure is about 54 at the equator,
 * and more toward the poles, so in the tropics, where most planting happens, a
 * 5 m reading showed as a circle more than twice that size. The dot is where
 * people judge a reading, so it has to agree with the number on the tile.
 *
 * The puck's own layers are drawn here too, because passing children to
 * UserLocation replaces its puck. They sit on the same animated source, so the
 * circle and the dot always move together. The circle layer is always mounted
 * (radius 0 until a reading arrives): layers stack in the order they are
 * added, and one added later would land on top of the dot.
 */
const AccurateUserLocation = ({ heading = true, minDisplacement }: Props) => {
  const position = useCurrentPosition({ minDisplacement })
  const accuracy = position?.coords.accuracy
  const latitude = position?.coords.latitude
  const course = heading ? position?.coords.heading : undefined
  const hasAccuracy = typeof accuracy === 'number' && accuracy > 0 && typeof latitude === 'number'

  return (
    <UserLocation heading={heading} minDisplacement={minDisplacement}>
      <Layer
        type="circle"
        id="tm-user-location-accuracy"
        source="mlrn-user-location"
        paint={{
          'circle-color': PUCK_BLUE,
          'circle-opacity': 0.2,
          'circle-pitch-alignment': 'map',
          'circle-radius-transition': { duration: 300, delay: 0 },
          'circle-radius': hasAccuracy ? (accuracyRadius(accuracy, latitude) as any) : 0,
        }}
      />
      <Layer
        type="circle"
        id="tm-user-location-white"
        source="mlrn-user-location"
        paint={{ 'circle-radius': 9, 'circle-color': '#fff', 'circle-pitch-alignment': 'map' }}
      />
      <Layer
        type="circle"
        id="tm-user-location-blue"
        source="mlrn-user-location"
        paint={{ 'circle-radius': 6, 'circle-color': PUCK_BLUE, 'circle-pitch-alignment': 'map' }}
      />
      {typeof course === 'number' && (
        <Layer
          type="symbol"
          id="tm-user-location-heading"
          source="mlrn-user-location"
          beforeId="tm-user-location-white"
          layout={{
            // Registered by UserLocation itself whenever `heading` is on.
            'icon-image': 'mlrn-user-location-puck-heading',
            'icon-allow-overlap': true,
            'icon-pitch-alignment': 'map',
            'icon-rotation-alignment': 'map',
            'icon-rotate': course,
          }}
        />
      )}
    </UserLocation>
  )
}

export default AccurateUserLocation
