import type { Event } from 'nostr-tools/pure'

export type NotificationEntry =
  | {
      type: 'activity'
      id: string
      kind: 'like' | 'repost'
      targetId: string
      events: Event[]
      createdAt: number
    }
  | {
      type: 'follow'
      id: string
      event: Event
      createdAt: number
    }
  | {
      type: 'post'
      id: string
      event: Event
      activity: 'mention' | 'reply' | 'quote'
      createdAt: number
    }

export function sortAndDedupeNotificationEvents(events: Event[]): Event[] {
  const unique = new Map<string, Event>()
  for (const event of events) unique.set(event.id, event)
  return [...unique.values()].sort(
    (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
  )
}

export function groupNotifications(events: Event[]): NotificationEntry[] {
  const unique = sortAndDedupeNotificationEvents(events)
  const follows = new Map<string, Event>()
  const posts: NotificationEntry[] = []
  const activities = new Map<string, Map<string, Event>>()

  for (const event of unique) {
    if (event.kind === 3) {
      const previous = follows.get(event.pubkey)
      if (!previous || previous.created_at < event.created_at) {
        follows.set(event.pubkey, event)
      }
      continue
    }
    if (event.kind === 7 && event.content !== '+') continue
    if (event.kind === 7 || event.kind === 6) {
      const targetId = event.tags.find(
        (tag) => tag[0] === 'e' && /^[0-9a-f]{64}$/i.test(tag[1] ?? ''),
      )?.[1]
      if (!targetId) continue
      const key = `${event.kind}:${targetId.toLowerCase()}`
      const actors = activities.get(key) ?? new Map<string, Event>()
      const previous = actors.get(event.pubkey)
      if (!previous || previous.created_at < event.created_at) {
        actors.set(event.pubkey, event)
      }
      activities.set(key, actors)
      continue
    }
    if (event.kind !== 1) continue
    const activity = event.tags.some((tag) => tag[0] === 'q')
      ? 'quote'
      : event.tags.some((tag) => tag[0] === 'e' && tag[3] !== 'mention')
        ? 'reply'
        : 'mention'
    posts.push({
      type: 'post',
      id: event.id,
      event,
      activity,
      createdAt: event.created_at,
    })
  }

  const groupedActivities: NotificationEntry[] = []
  for (const [key, actors] of activities) {
    const [kind, targetId] = key.split(':')
    const activityEvents = [...actors.values()].sort(
      (a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id),
    )
    const first = activityEvents[0]
    if (!first) continue
    groupedActivities.push({
      type: 'activity',
      id: key,
      kind: kind === '7' ? 'like' : 'repost',
      targetId,
      events: activityEvents,
      createdAt: first.created_at,
    })
  }

  const groupedFollows: NotificationEntry[] = [...follows.values()].map((event) => ({
    type: 'follow',
    id: event.id,
    event,
    createdAt: event.created_at,
  }))

  return [...posts, ...groupedActivities, ...groupedFollows].sort(
    (a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id),
  )
}

export function countUnreadNotifications(events: Event[], lastReadAt: number): number {
  return groupNotifications(sortAndDedupeNotificationEvents(events))
    .filter((entry) => entry.createdAt * 1000 > lastReadAt)
    .length
}
