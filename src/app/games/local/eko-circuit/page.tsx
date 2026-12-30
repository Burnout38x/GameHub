import ArcadeEntry from '@/components/ArcadeEntry';

export const metadata = {
  title: 'Eko Circuit · GameHub',
  description: 'Hit the boost pads on a 4.8 km waterfront sprint. Race five rivals, beat a friend’s time, or go head to head in a room.',
};

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  return <ArcadeEntry slug="eko-circuit" mode={(await searchParams).mode} />;
}
