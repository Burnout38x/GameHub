import { redirect } from 'next/navigation';
import { getPageUser } from '@/lib/supabase/server';
import FriendsDashboard from '@/components/social/FriendsDashboard';

export const dynamic = 'force-dynamic';
export default async function FriendsPage() {
  const { data: { user } } = await getPageUser();
  if (!user) redirect('/login?next=%2Ffriends');
  return <FriendsDashboard />;
}
