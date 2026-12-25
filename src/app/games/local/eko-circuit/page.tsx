import ArcadeEntry from '@/components/ArcadeEntry';

export const metadata = {
  title: 'Eko Circuit · GameHub',
  description: 'Race five rivals solo or create a room for a two-player race along the Lagos waterfront.',
};

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  return <ArcadeEntry slug="eko-circuit" mode={(await searchParams).mode} />;
}
