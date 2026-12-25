import ArcadeEntry from '@/components/ArcadeEntry';

export const metadata = {
  title: 'Lagoon Launch · GameHub',
  description: 'Pull back and release to play a solo challenge or host a two-player slingshot room.',
};

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  return <ArcadeEntry slug="lagoon-launch" mode={(await searchParams).mode} />;
}
