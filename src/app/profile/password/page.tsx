import { redirect } from 'next/navigation';
import AccountSpread from '@/components/AccountSpread';
import ChangePasswordForm from '@/components/ChangePasswordForm';
import { getPageUser } from '@/lib/supabase/server';

export default async function ProfilePasswordPage() {
  const { data: { user } } = await getPageUser();
  if (!user) redirect('/login?next=/profile/password');
  return (
    <AccountSpread>
      <ChangePasswordForm accountId={user.id} email={user.email} mode="profile" />
    </AccountSpread>
  );
}
