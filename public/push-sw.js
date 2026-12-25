// Only for push. The push itself is empty; what to say is asked from the site, with the reader's own sign-in.
const HOME = '/social';
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const pulse = await fetch('/api/social/pulse', { credentials: 'include' }).then((response) => response.json()).catch(() => null);
    const note = pulse && pulse.latest;
    await self.registration.showNotification(note ? note.title : 'Undone', {
      body: note ? note.body : 'Somebody knocked on your window.', icon: '/icon-192.png', badge: '/icon-192.png', tag: note ? note.id : 'undone', data: (note && note.href) || HOME,
    });
  })());
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const asked = new URL(event.notification.data || HOME, self.location.origin);
    const to = asked.origin === self.location.origin ? asked.href : new URL(HOME, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // The page it leads to, else one that shows the social page anyway.
    const open = windows.find((page) => page.url === to) || windows.find((page) => new URL(page.url).pathname === HOME);
    if (!open) return self.clients.openWindow(to);
    await open.focus();
    // Only pages under this worker's care may be moved.
    return open.url === to ? undefined : open.navigate(to).catch(() => self.clients.openWindow(to));
  })());
});
