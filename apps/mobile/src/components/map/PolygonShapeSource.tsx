import { StyleProp } from 'react-native'
import React from 'react'
import { GeoJSONSource, Layer, LineLayerStyle, PressEventWithFeatures } from '@maplibre/maplibre-react-native'
import { NativeSyntheticEvent } from 'react-native'
import { useSelector } from 'react-redux'
import { RootState } from 'src/store'
import { FillColor, NEW_PRIMARY, WHITE } from 'src/utils/constants/colors'


const polyline: StyleProp<LineLayerStyle> = {
  lineWidth: 2,
  lineJoin: 'bevel',
}

interface Props {
  geoJSON: any
  // The record the user tapped. It stays strong and all others are dimmed, so
  // the team can still see what lies around it.
  selectedId?: string
  onShapeSourcePress: (id: string, isPlot?: boolean) => void
}



const PolygonShapeSource = (props: Props) => {
  const { geoJSON, selectedId, onShapeSourcePress } = props
  const isSatellite = useSelector(
    (state: RootState) => state.displayMapState.mainMapView === 'SATELLITE'
  )
  const handlePress = (e: NativeSyntheticEvent<PressEventWithFeatures>) => {
    if (e.nativeEvent?.features?.[0]) {
      onShapeSourcePress(e.nativeEvent.features[0].properties.id || '', e.nativeEvent.features[0].properties.isPlot || false)
    }
  }
  const isSelected: any = ['==', ['get', 'id'], selectedId || '']
  const opacity = (normal: number, dimmed: number): any =>
    selectedId ? ['case', isSelected, normal, dimmed] : normal
  // An entire site is a dot, and shows its shape only while it is selected.
  const shapeFilter: any = [
    'all',
    ['==', ['geometry-type'], 'Polygon'],
    ['any', ['==', ['get', 'site'], false], isSelected],
  ]
  return (
    <GeoJSONSource
      id={'polygon'}
      data={geoJSON}
      onPress={handlePress}>
      <Layer
        id={'polyFill'}
        type="fill"
        style={{
          fillOpacity: opacity(0.5, 0.15),
          fillColor: FillColor
        }}
        filter={shapeFilter}
      />
      <Layer
        id={'polyline'}
        type="line"
        style={{
          ...polyline, lineColor: FillColor, lineOpacity: opacity(1, 0.5)
        }}
        filter={shapeFilter}
      />
      <Layer
        id={'singleSelectedPointHalo'}
        type="circle"
        style={{
          circleColor: isSatellite ? WHITE : NEW_PRIMARY,
          circleOpacity: opacity(0.9, 0.4),
          circleRadius: 8,
        }}
        filter={['all', ["==", ["geometry-type"], "Point"], ['==', ['get', 'site'], false]]} />
      <Layer
        id={'singleSelectedPolyCircle'}
        type="circle"
        style={{
          circleOpacity: opacity(0.8, 0.4),
          circleStrokeOpacity: opacity(1, 0.4),
          circleColor: FillColor,
          circleRadius: 5,
          circleStrokeWidth: 2,
          circleStrokeColor: isSatellite ? NEW_PRIMARY : WHITE,
        }}
        filter={['all', ["==", ["geometry-type"], "Point"], ['==', ['get', 'site'], false]]} />
      <Layer id={'entireSite'} type="circle" style={{
        circleOpacity: opacity(0.9, 0.4), circleColor: FillColor,
        circleStrokeOpacity: opacity(1, 0.4),
        circleStrokeWidth: 2,
        circleStrokeColor: isSatellite ? NEW_PRIMARY : WHITE,
        circleRadius: [
          'interpolate',
          ['linear'],
          ['zoom'],
          1, 1,
          4, 1,
          8, 5,
          12, 10,
          20, 5,
          22, 5
        ],
        circleTranslate: [0, 0]
      }}
        filter={['all', ['==', ['get', 'site'], true], ['any', ['!', isSelected], ['==', ['geometry-type'], 'Point']]]}
      />
    </GeoJSONSource>
  )
}
export default PolygonShapeSource
