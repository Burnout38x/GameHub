'use client';

export default function PlayersEditor({
  names,
  onChange,
  max = 6,
}: {
  names: string[];
  onChange: (names: string[]) => void;
  max?: number;
}) {
  function addPlayer() {
    const used = new Set(names.map(name => name.trim().toLowerCase()));
    let next = names.length + 1;
    while (used.has(`player ${next}`)) next++;
    onChange([...names, `Player ${next}`]);
  }
  return (
    <>
      <div className="grid gap-2 min-[480px]:grid-cols-2">
        {names.map((n, i) => (
          <div key={i} className="flex gap-2">
            <input
              className="input"
              aria-label={`Player ${i + 1} name`}
              maxLength={18}
              value={n}
              placeholder={`Player ${i + 1}`}
              onChange={(e) => onChange(names.map((v, j) => (j === i ? e.target.value : v)))}
            />
            {names.length > 2 && (
              <button
                type="button"
                aria-label={`Remove player ${i + 1}`}
                className="btn-danger !w-12 shrink-0 !px-0"
                onClick={() => onChange(names.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      {names.length < max && (
        <button type="button" className="btn-secondary mt-2 !py-3" onClick={addPlayer}>
          + Add player
        </button>
      )}
    </>
  );
}
