// The motif, label and paper stock distinguish quizzes without encoding an answer.
const packs: Record<string, [string, string]> = {
  'doctor-dash': ['Clinical round', 'M1 12h6l3-8 4 16 3-8h6'],
  'riddle-rush': ['Solve the riddle', 'M8 7a4 4 0 1 1 6 3.5Q12 12 12 14m0 4v.5M4 2H2v3m18 17h2v-3'],
  'emoji-movie': ['Name the film', 'M2 4h20v16H2zM6 4v16M18 4v16M2 9h4m12 0h4M2 15h4m12 0h4M10 9l4 3-4 3z'],
  'movie-trivia': ['Film trivia', 'M3 10h18v11H3zM3 10 2 6l18-4 1 4zM7 5l3 3m3-4 3 3M7 15h10'],
  'mystery-card': ['What am I?', 'M7 4h13v17H7zM4 18 2 3l13-1m-2 6 3 4-3 4-3-4z'],
  'reverse-definition': ['Find the word', 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M5 9l4 1m6 0 4-1'],
  'mental-math-duel': ['Mental arithmetic', 'M2 6h8M6 2v8m8-4h8M3 15l6 6m0-6-6 6m11-5h8m-8 4h8'],
};

export default function QuizTicket({ slug }: { slug: string }) {
  const pack = packs[slug];
  if (!pack) return null;
  return <div className="quiz-pack">
    <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={pack[1]} /></svg>
    {pack[0]}
  </div>;
}
