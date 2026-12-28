import type { CountryGuide as Guide } from '@/types';

const H2 = 'display text-[clamp(28px,3.6vw,44px)]';

/** What to know before the trip: rules, then where to land or give papers. */
export default function CountryGuide({ guide }: { guide: Guide }) {
  const { rules, places } = guide;
  return (
    <>
      {rules.length > 0 && (
        <section aria-labelledby="rules" className="grid gap-5">
          <h2 id="rules" className={H2}>Before you fly</h2>
          <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {rules.map((r, i) => (
              <li key={r.title} className="flex gap-4 rounded-[22px] bg-slate-50 p-5">
                <span aria-hidden className="text-[32px] font-extrabold leading-none tracking-tight text-brand-600">{i + 1}</span>
                <span><h3 className="text-lg font-bold leading-snug">{r.title}</h3><p className="mt-1 text-slate-500">{r.text}</p></span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {places.list.length > 0 && (
        <section aria-labelledby="places" className="grid gap-5">
          <h2 id="places" className={H2}>{places.title}</h2>
          <ul className="flex flex-wrap gap-2">
            {places.list.map((p) => (
              <li key={p.code + p.name} className="flex min-h-[44px] items-center gap-2 rounded-full border border-slate-200 px-4 font-semibold">
                {p.code && <b className="font-mono text-sm text-brand-600">{p.code}</b>}{p.name}
              </li>
            ))}
          </ul>
          {places.note && <p className="max-w-[64ch] text-slate-500">{places.note}</p>}
        </section>
      )}
    </>
  );
}
