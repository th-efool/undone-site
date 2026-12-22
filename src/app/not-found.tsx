import Link from 'next/link';
import { StatusPage } from '@/src/client/components/global/StatusPage/StatusPage';

export default function NotFound() {
  return (
    <StatusPage
      title="Nothing here"
      message="This page doesn't exist, or it's private and you don't have access to it."
      action={<Link href="/explore">Explore cohorts</Link>}
    />
  );
}
