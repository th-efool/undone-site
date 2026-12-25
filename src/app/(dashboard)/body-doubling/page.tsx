import { redirect } from 'next/navigation';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';

/** It lives on the social page now. Old links and pushes still come here. */
export default function BodyDoublingPage() {
  redirect(SOCIAL_PATH);
}
