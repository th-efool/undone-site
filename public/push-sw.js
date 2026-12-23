// Only for push. The push itself is empty; what to say is asked from the site, with the reader's own sign-in.
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const pulse = await fetch('/api/social/pulse', { credentials: 'include' }).then((response) => response.json()).catch(() => null);
    const note = pulse && pulse.latest;
    await self.registration.showNotification(note ? note.title : 'Undone', {
      body: note ? note.body : 'Somebody knocked on your window.', icon: '/icon-192.png', badge: '/icon-192.png', tag: note ? note.id : 'undone', data: '/body-doubling',
    });
  })());
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    const open = windows.find((page) => new URL(page.url).pathname.startsWith(event.notification.data));
    return open ? open.focus() : self.clients.openWindow(event.notification.data);
  }));
});
