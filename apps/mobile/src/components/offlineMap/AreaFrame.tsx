import React from 'react'
import { StyleSheet, View } from 'react-native'
import { FrameRect } from 'src/offlineMap/tiles'

interface Props {
  width: number
  height: number
  frame: FrameRect
}

const SHADE = 'rgba(0, 0, 0, 0.38)'
const CORNER = 22

/**
 * Shades the map outside the box that will be saved, so "what is saved" is
 * something you can see rather than "whatever the screen happens to show".
 * Draws only; every touch goes through to the map.
 */
const AreaFrame = ({ width, height, frame }: Props) => {
  const { left, top, right, bottom } = frame
  const boxWidth = right - left
  const boxHeight = bottom - top
  if (boxWidth <= 0 || boxHeight <= 0) return null
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[styles.shade, { left: 0, top: 0, width, height: top }]} />
      <View style={[styles.shade, { left: 0, top: bottom, width, height: Math.max(0, height - bottom) }]} />
      <View style={[styles.shade, { left: 0, top, width: left, height: boxHeight }]} />
      <View style={[styles.shade, { left: right, top, width: Math.max(0, width - right), height: boxHeight }]} />
      <View style={[styles.box, { left, top, width: boxWidth, height: boxHeight }]}>
        <View style={[styles.corner, styles.topLeft]} />
        <View style={[styles.corner, styles.topRight]} />
        <View style={[styles.corner, styles.bottomLeft]} />
        <View style={[styles.corner, styles.bottomRight]} />
      </View>
    </View>
  )
}

export default AreaFrame

const styles = StyleSheet.create({
  shade: { position: 'absolute', backgroundColor: SHADE },
  box: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.8)',
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: '#FFFFFF',
  },
  topLeft: { left: -2, top: -2, borderLeftWidth: 4, borderTopWidth: 4 },
  topRight: { right: -2, top: -2, borderRightWidth: 4, borderTopWidth: 4 },
  bottomLeft: { left: -2, bottom: -2, borderLeftWidth: 4, borderBottomWidth: 4 },
  bottomRight: { right: -2, bottom: -2, borderRightWidth: 4, borderBottomWidth: 4 },
})
