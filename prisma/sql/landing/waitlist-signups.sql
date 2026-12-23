-- Early access sign-ups from /waitlist. Additive: touches no other table.
CREATE TABLE IF NOT EXISTS public.waitlist_signups (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    channel TEXT NOT NULL DEFAULT '',
    consent TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_email_phone_key ON public.waitlist_signups (email, phone);
