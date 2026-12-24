import { getImageProps } from 'next/image';

export default function AccountSpread({ children, label = 'GameHub account' }: { children: React.ReactNode; label?: string }) {
  const { props } = getImageProps({
    src: '/brand/club-table.webp', alt: 'Friends playing a tabletop game in Lagos',
    fill: true, sizes: '580px', fetchPriority: 'high', loading: 'eager',
  });
  return (
    <section className="account-spread" aria-label={label}>
      <div className="account-print">
        <picture>
          <source media="(max-width: 759px)" srcSet="/brand/club-table-mobile.webp" />
          <img {...props} alt={props.alt} />
        </picture>
      </div>
      <div className="account-paper">{children}</div>
    </section>
  );
}
