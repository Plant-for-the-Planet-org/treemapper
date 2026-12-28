import { StyleSheet, View, Text, ScrollView, Image, TouchableOpacity, ActivityIndicator } from 'react-native'
import React, { useState, useEffect } from 'react'
import Header from 'src/components/common/Header'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Colors, Typography } from 'src/utils/constants'
import { scaleFont, scaleSize } from 'src/utils/constants/mixins'
import { RouteProp, useRoute } from '@react-navigation/native'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { getNotifications, markNotificationAsRead } from 'src/api/api.fetch'
import { refreshUnread } from 'src/notifications/unread'
import { AppNotification } from 'src/types/type/notification.type'
import { Ionicons } from '@expo/vector-icons'
import { usePostHog } from 'posthog-react-native'
import { captureAnalyticsEvent, AnalyticsEvents } from 'src/utils/analytics'
import i18next from 'src/locales/index'
import { openReminder, reminderFromLink } from 'src/remeasurement/pushTap'

type NotificationDetailRouteProp = RouteProp<RootStackParamList, 'NotificationDetail'>

const PAGE_SIZE = 100

/** There is no route for a single message, so it is looked up in the list. */
const findNotification = async (uid: string): Promise<{ found?: AppNotification; failed: boolean }> => {
  for (let page = 1; ; page++) {
    const { success, response } = await getNotifications(page, PAGE_SIZE)
    const items: AppNotification[] | undefined = response?.data?.notifications
    if (!success || !items) return { failed: true }
    const found = items.find(item => item.uid === uid)
    if (found || !response.data.pagination?.hasNextPage) return { found, failed: false }
  }
}

const NotificationDetailView = () => {
  const route = useRoute<NotificationDetailRouteProp>()
  const { notificationUid, known } = route.params
  const [notification, setNotification] = useState<Partial<AppNotification> | null>(known ?? null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const posthog = usePostHog()

  useEffect(() => {
    let current = true

    const load = async () => {
      setNotification(known ?? null)
      setFailed(false)
      let full = known?.createdAt ? (known as AppNotification) : undefined
      if (!full) {
        setLoading(true)
        const result = await findNotification(notificationUid)
        if (!current) return
        full = result.found
        setFailed(result.failed)
        // Without an answer the text of the push stays on screen. With one, a
        // message that is not in this person's list is not shown: the push can
        // be from someone who used this phone before.
        if (!result.failed) setNotification(full ?? null)
      }
      setLoading(false)
      if (!full) return
      // Track which notifications users open and whether they were already
      // read (opened from notification history vs a fresh push).
      captureAnalyticsEvent(posthog, AnalyticsEvents.NOTIFICATION_OPENED, {
        notification_type: full.type,
        category: full.category,
        priority: full.priority,
        was_unread: !full.isRead,
      })
      if (!full.isRead) {
        await markNotificationAsRead(full.uid)
        void refreshUnread()
      }
    }

    void load()
    return () => {
      current = false
    }
  }, [notificationUid, attempt])

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const getPriorityColor = (priority?: string) => {
    switch (priority) {
      case 'HIGH':
        return Colors.NEW_PRIMARY || '#007A49'
      case 'MEDIUM':
        return '#FFA500'
      case 'LOW':
        return Colors.TEXT_LIGHT
      default:
        return Colors.TEXT_LIGHT
    }
  }

  if (loading && !notification?.message) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Header label={i18next.t('label.notification_detail_title')} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={Colors.NEW_PRIMARY || '#007A49'} />
        </View>
      </SafeAreaView>
    )
  }

  if (!notification?.message) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Header label={i18next.t('label.notification_detail_title')} />
        <View style={styles.emptyContainer}>
          <Ionicons name="alert-circle-outline" size={64} color={Colors.TEXT_LIGHT} />
          <Text style={styles.emptyText}>
            {i18next.t(failed ? 'label.notifications_failed' : 'label.notification_not_found')}
          </Text>
          {failed && (
            <TouchableOpacity style={styles.actionButton} onPress={() => setAttempt(attempt + 1)}>
              <Text style={styles.actionButtonText}>{i18next.t('label.try_again')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>
    )
  }

  const reminder = reminderFromLink(notification.actionUrl)

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header label={i18next.t('label.notification_detail_title')} />
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.content}>
        {!!notification.image && (
          <Image source={{ uri: notification.image }} style={styles.image} />
        )}
        
        <View style={styles.headerSection}>
          <Text style={styles.title}>{notification.title}</Text>
          <View style={styles.metaRow}>
            {!!notification.createdAt && <Text style={styles.date}>{formatDate(notification.createdAt)}</Text>}
            {notification.priority && (
              <View style={[styles.priorityBadge, { backgroundColor: getPriorityColor(notification.priority) }]}>
                <Text style={styles.priorityText}>{notification.priority}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.messageSection}>
          <Text style={styles.message}>{notification.message}</Text>
        </View>

        {notification.category && (
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Category:</Text>
            <Text style={styles.infoValue}>{notification.category}</Text>
          </View>
        )}

        {notification.type && (
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Type:</Text>
            <Text style={styles.infoValue}>{notification.type}</Text>
          </View>
        )}

        {reminder && (
          <TouchableOpacity style={styles.actionButton} onPress={() => openReminder(reminder)}>
            <Text style={styles.actionButtonText}>{i18next.t('label.remeasure_show_trees')}</Text>
            <Ionicons name="arrow-forward" size={20} color={Colors.WHITE} />
          </TouchableOpacity>
        )}

        {!!notification.actionUrl && !!notification.actionText && (
          <TouchableOpacity style={styles.actionButton}>
            <Text style={styles.actionButtonText}>{notification.actionText}</Text>
            <Ionicons name="arrow-forward" size={20} color={Colors.WHITE} />
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

export default NotificationDetailView

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.WHITE,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: scaleSize(20),
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: scaleSize(80),
  },
  emptyText: {
    fontSize: scaleFont(18),
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.TEXT_COLOR,
    marginTop: scaleSize(16),
  },
  image: {
    width: '100%',
    height: scaleSize(200),
    borderRadius: 12,
    marginBottom: scaleSize(20),
    backgroundColor: Colors.BACKDROP_COLOR,
  },
  headerSection: {
    marginBottom: scaleSize(20),
  },
  title: {
    fontSize: scaleFont(24),
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.DARK_TEXT_COLOR,
    marginBottom: scaleSize(12),
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  date: {
    fontSize: scaleFont(14),
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.TEXT_LIGHT,
  },
  priorityBadge: {
    paddingHorizontal: scaleSize(12),
    paddingVertical: scaleSize(6),
    borderRadius: 6,
  },
  priorityText: {
    fontSize: scaleFont(12),
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.WHITE,
    textTransform: 'uppercase',
  },
  messageSection: {
    marginBottom: scaleSize(24),
    paddingBottom: scaleSize(24),
    borderBottomWidth: 1,
    borderBottomColor: Colors.BACKDROP_COLOR,
  },
  message: {
    fontSize: scaleFont(16),
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.TEXT_COLOR,
    lineHeight: scaleFont(24),
  },
  infoRow: {
    flexDirection: 'row',
    marginBottom: scaleSize(12),
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: scaleFont(14),
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.TEXT_COLOR,
    marginRight: scaleSize(8),
    width: scaleSize(100),
  },
  infoValue: {
    fontSize: scaleFont(14),
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.TEXT_LIGHT,
    flex: 1,
    textTransform: 'capitalize',
  },
  actionButton: {
    flexDirection: 'row',
    backgroundColor: Colors.NEW_PRIMARY || '#007A49',
    borderRadius: 8,
    padding: scaleSize(16),
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: scaleSize(20),
  },
  actionButtonText: {
    fontSize: scaleFont(16),
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.WHITE,
    marginRight: scaleSize(8),
  },
})
