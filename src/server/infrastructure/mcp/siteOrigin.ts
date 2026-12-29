/** Where an invite link points. Never taken from the request on the live site. */
export const siteOrigin = (request: Request) => (process.env.NODE_ENV === 'production' ? process.env.NEXT_PUBLIC_APP_URL || 'https://www.undone.one' : new URL(request.url).origin);
