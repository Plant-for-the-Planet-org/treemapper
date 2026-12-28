import { StyleSheet, Text, View } from 'react-native'
import React from 'react'
import { Colors, Typography } from 'src/utils/constants'
import { useUnreadCount } from 'src/notifications/unread'

/** The number of unread messages, on the corner of the button around it. */
const UnreadBadge = () => {
  const count = useUnreadCount()
  if (count === 0) return null
  return (
    <View style={styles.badge} pointerEvents="none">
      <Text style={styles.label} allowFontScaling={false}>{count > 99 ? '99+' : count}</Text>
    </View>
  )
}

export default UnreadBadge

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -7,
    right: -7,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D92D20',
    borderWidth: 1.5,
    borderColor: Colors.WHITE,
  },
  label: {
    color: Colors.WHITE,
    fontSize: 11,
    lineHeight: 14,
    fontFamily: Typography.FONT_FAMILY_BOLD,
  },
})
