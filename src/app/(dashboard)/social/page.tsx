import { Suspense } from 'react';
import { ChatBones } from '@/src/modules/messaging/client/chat/ChatBones';
import { ChatPage } from '@/src/modules/messaging/client/chat/ChatPage';

export default function SocialPage() {
  return <Suspense fallback={<ChatBones />}><ChatPage /></Suspense>;
}
