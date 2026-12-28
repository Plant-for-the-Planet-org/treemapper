/** One entry of `GET /mobile/notifications`. */
export interface AppNotification {
  uid: string
  type: string
  title: string
  message: string
  isRead: boolean
  priority?: string
  category?: string
  actionUrl?: string
  actionText?: string
  image?: string
  createdAt: string
}
