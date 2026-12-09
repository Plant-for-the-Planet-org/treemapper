import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { FadeIn } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'

import {
  acknowledgeGuideStep,
  setGuideCollapsed,
  stopGuide,
  useGuideState,
} from 'src/guide/guideStore'
import { Colors, Typography } from 'src/utils/constants'
import { scaleFont } from 'src/utils/constants/mixins'

// Clears a screen header at the top, and at the bottom the tab bar plus the
// "+" button that rises above it (up to ~110 over the inset, see
// `tabBarGeometry.ts`), so the card sits next to the controls, not on them.
const TOP_OFFSET = 64
const BOTTOM_OFFSET = 124

/**
 * The walkthrough's only piece of UI besides the rings: a card that says what
 * to do on this screen. Mounted once, above the navigator.
 *
 * It is deliberately not an overlay. The wrapper passes every touch through
 * (`box-none`), so the whole app stays usable while the card is up, and the
 * card itself can be shrunk to a pill when it is in the way.
 */
const GuideCard = () => {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const guide = useGuideState(s => s.guide)
  const view = useGuideState(s => s.view)
  const collapsed = useGuideState(s => s.collapsed)

  if (!guide || view.kind === 'idle' || view.kind === 'quiet') {
    return null
  }

  const placement = view.kind === 'step' ? view.step.placement ?? 'bottom' : 'bottom'
  const position =
    placement === 'top'
      ? { top: insets.top + TOP_OFFSET }
      : { bottom: insets.bottom + BOTTOM_OFFSET }
  const stepLabel =
    view.kind === 'step'
      ? t('label.guide_step_of', { current: view.index + 1, total: view.total })
      : ''

  if (collapsed && view.kind !== 'done') {
    return (
      <View style={[styles.layer, position, styles.pillRow]} pointerEvents="box-none">
        <Pressable
          style={styles.pill}
          onPress={() => setGuideCollapsed(false)}
          accessibilityRole="button"
          accessibilityLabel={t('label.guide_show')}>
          <Ionicons name="help-buoy" size={16} color={Colors.WHITE} />
          <Text style={styles.pillText}>{stepLabel || t('label.guide_show')}</Text>
        </Pressable>
      </View>
    )
  }

  let title: string
  let body: string
  let action: { label: string; onPress: () => void } | null = null
  if (view.kind === 'step') {
    title = t(`label.${view.step.title}`)
    body = t(`label.${view.step.body}`)
    if (view.step.finish) {
      action = { label: t('label.guide_finish'), onPress: acknowledgeGuideStep }
    } else if (view.step.acknowledge) {
      action = { label: t('label.guide_got_it'), onPress: acknowledgeGuideStep }
    }
  } else if (view.kind === 'done') {
    title = t(`label.${guide.doneTitle}`)
    body = t(`label.${guide.doneBody}`)
    action = { label: t('label.guide_close'), onPress: stopGuide }
  } else {
    title = t('label.guide_away_title')
    body = t('label.guide_away_desc')
  }

  // Keyed by what is on show, so each new instruction fades in and the user
  // notices that it changed.
  const contentKey = view.kind === 'step' ? view.step.id : view.kind

  return (
    <View style={[styles.layer, position]} pointerEvents="box-none">
      <Animated.View
        key={contentKey}
        entering={FadeIn.duration(220)}
        style={styles.card}
        accessibilityLiveRegion="polite">
        <View style={styles.topRow}>
          <Text style={styles.eyebrow} numberOfLines={1}>
            {t(`label.${guide.name}`)}
            {stepLabel ? `  ·  ${stepLabel}` : ''}
          </Text>
          {view.kind !== 'done' && (
            <Pressable
              hitSlop={10}
              onPress={() => setGuideCollapsed(true)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={t('label.guide_hide')}>
              <Ionicons name="chevron-down" size={18} color={Colors.TEXT_COLOR} />
            </Pressable>
          )}
          <Pressable
            hitSlop={10}
            onPress={stopGuide}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={t('label.guide_stop')}>
            <Ionicons name="close" size={18} color={Colors.TEXT_COLOR} />
          </Pressable>
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
        {action && (
          <View style={styles.actionRow}>
            <Pressable
              onPress={action.onPress}
              style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
              accessibilityRole="button">
              <Text style={styles.actionText}>{action.label}</Text>
            </Pressable>
          </View>
        )}
      </Animated.View>
    </View>
  )
}

export default GuideCard

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: Colors.WHITE,
    borderRadius: 14,
    paddingTop: 10,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderLeftWidth: 4,
    borderLeftColor: Colors.NEW_PRIMARY,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  eyebrow: {
    flex: 1,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: scaleFont(11),
    color: Colors.NEW_PRIMARY,
    letterSpacing: 0.3,
  },
  iconButton: {
    marginLeft: 12,
    padding: 2,
  },
  title: {
    marginTop: 4,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: scaleFont(16),
    color: Colors.TEXT_COLOR,
  },
  body: {
    marginTop: 4,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: scaleFont(13),
    lineHeight: scaleFont(19),
    color: Colors.DARK_TEXT_COLOR,
  },
  actionRow: {
    marginTop: 12,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  action: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.NEW_PRIMARY,
  },
  actionPressed: {
    opacity: 0.8,
  },
  actionText: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: scaleFont(14),
    color: Colors.WHITE,
  },
  pillRow: {
    alignItems: 'flex-end',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: Colors.NEW_PRIMARY,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 6,
  },
  pillText: {
    marginLeft: 6,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: scaleFont(13),
    color: Colors.WHITE,
  },
})
