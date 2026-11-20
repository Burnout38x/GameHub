import type { Metadata } from 'next';
import DuetLocal from '@/components/duet/DuetLocal';

export const metadata: Metadata = { title: 'Which of Us? · GameHub', description: 'A two-player couples card game. Compare your private picks or predict your partner’s answers.' };
export default function Page() { return <DuetLocal />; }
