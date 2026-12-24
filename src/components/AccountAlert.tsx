import Link from 'next/link';
import { ACCOUNT_UNAVAILABLE } from '@/lib/account-errors';

export default function AccountAlert({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="account-error">
      {message}
      {message === ACCOUNT_UNAVAILABLE && (
        <span className="mt-2 block font-semibold">
          Try <Link className="inline-block" href="/games#solo">solo games</Link> or <Link className="inline-block" href="/games#local">pass &amp; play</Link>.
        </span>
      )}
    </p>
  );
}
