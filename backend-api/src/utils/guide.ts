import type { ICountry } from '../models/Country';
import { AIRPORTS, ANSWERS, CITIES, EXTRA, FEVER, FEVER_BACK, ON_ARRIVAL, SCHENGEN, SCHENGEN_CITIES, SHORT_NAMES, malaysia } from './guideFacts';
import { istDay } from './ist';

export interface Guide {
  rules: { title: string; text: string }[];
  places: { title: string; list: { code: string; name: string }[]; note: string };
  faqs: { question: string; answer: string }[];
}
export type GuidePart = keyof Guide;
type Visa = { name: string; visaSubType?: string; entry?: string[]; stayDuration?: string; processingTime?: string; price?: number; adultPrice?: number; adultVfsFee?: number };

const big = (text: string) => text[0].toUpperCase() + text.slice(1);
const either = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`);
const kindOf = (v: Visa) =>
  /arrival/i.test(v.visaSubType || '') || /arrival card/i.test(v.name) ? 'arrival'
    : /sticker/i.test(v.visaSubType || '') ? 'sticker'
      : /e-?visa/i.test(v.visaSubType || '') ? 'online' : '';

const FEE: [string, string] = ['The visa fee does not come back', 'Once your form is sent, the visa fee is not returned, also when the answer is no.'];

/**
 * The ready text for a country's page, written from its visas and from guideFacts.ts. Countries we
 * have no facts for get only the rules that are true everywhere.
 */
export function guideOf(country: Pick<ICountry, 'name' | 'flag'>, visas: Visa[], today = istDay()): Guide {
  const id = country.flag.toLowerCase();
  const name = SHORT_NAMES[id] || country.name;
  const europe = SCHENGEN.includes(id);
  const changed = id === 'my' ? malaysia(today) : null;
  const known = europe || !!AIRPORTS[id] || !!CITIES[id];
  const kinds = visas.map(kindOf);
  const main = kinds.find((k) => k !== 'arrival') ?? (kinds.length ? 'arrival' : '');
  const inPerson = europe || main === 'sticker' || id === 'gb';
  const arrival = main === 'arrival';

  return { rules: rules(), places: places(), faqs: faqs() };

  function rules(): Guide['rules'] {
    const show = (list: [string, string][]) => list.map(([title, text]) => ({ title, text }));
    if (europe) {
      return show([
        ['Passport not older than 10 years', 'Issued in the last 10 years, valid 3 months after you come back, with 2 empty pages.'],
        ['Cover of €30,000', 'Your travel insurance must cover €30,000 or more, in all Schengen countries, for every day of the trip.'],
        ['Fingerprints in person', 'You go to the visa centre once. Children below 12 give no fingerprints.'],
        ['Apply where you stay longest', `Most nights in ${name}? Then this is the right visa. Same nights in two countries? Apply for the first one you enter.`],
        ['90 days in any 180', 'All your days in all Schengen countries count together.'],
        FEE,
      ]);
    }
    const extra: [string, string][] = [
      ...(changed?.extra ?? EXTRA[id] ?? []),
      ...(FEVER.includes(id) ? [['Yellow fever card', `${big(name)} asks for this vaccine card. Take the vaccine at a government centre, 10 days or more before you fly.`] as [string, string]] : []),
      ...(FEVER_BACK.includes(id) ? [['Yellow fever card', 'India can ask for this vaccine card when you come back from here. Take the vaccine 10 days or more before you fly.'] as [string, string]] : []),
    ];
    const same: [string, string] = ['Same name everywhere', 'Name, birth date and passport number must be the same on the passport, the form and the ticket.'];
    const back: [string, string] = ['Show your way back', 'Keep the return ticket and the hotel booking on your phone. The officer can ask for them.'];
    const usual: [string, string][] = arrival
      ? [same, back, ['Only for a holiday', 'Work, study or a longer stay need a visa. Ask us first.']]
      : inPerson
        ? [['Only true papers', 'One wrong paper can close the door for years. If something is missing, tell us. We find a clean way.'], same, ['Visa first, ticket later', 'Until the visa is in your hand, book only what you can cancel.'], back]
        : [same, ['Carry a print', 'Keep one print with your passport and one copy on your phone. The airline checks it in India.'], back, ['Not longer than your visa', 'Count your days from the day you land. An extra day can mean a fine.']];
    return show([
      ['6 months on your passport', `Keep 6 months or more on it from the day you land in ${name}, and 2 empty pages.`],
      ...[...extra, ...usual].slice(0, arrival ? 5 : 4),
      ...(arrival ? [] : [FEE]),
    ]);
  }

  function places(): Guide['places'] {
    const airports = AIRPORTS[id];
    if (airports) {
      return {
        title: airports.length === 1 ? 'Where you land' : 'Popular airports to land at', list: airports.map(([code, city]) => ({ code, name: city })),
        note: 'Another airport, by road or by sea? Ask us first. Not every border takes every visa.',
      };
    }
    const cities = europe ? SCHENGEN_CITIES : CITIES[id];
    if (!cities) return { title: '', list: [], note: '' };
    return {
      title: 'Where papers are given in India', list: cities.split(', ').map((city) => ({ code: '', name: city })),
      note: `Not every city takes papers for every country. We tell you the nearest one for ${name} before we book your visit.`,
    };
  }

  function faqs(): Guide['faqs'] {
    const own = changed?.answers ?? ANSWERS[id] ?? {};
    const real = visas.filter((_, i) => kinds[i] !== 'arrival');
    const stays = [...new Set(real.map((v) => v.stayDuration?.trim()).filter((x): x is string => !!x))];
    const entries = new Set(real.flatMap((v) => v.entry || []));
    const ready = (real[0] ?? visas[0])?.processingTime?.trim();
    const out: [string, string][] = [];

    const need = own.need
      ?? (europe ? `Yes. ${big(name)} is a Schengen country. One Schengen visa lets you visit all Schengen countries on the same trip.`
        : !known ? ''
          : inPerson ? 'Yes. The embassy decides before you travel, so start early.'
            : ON_ARRIVAL.includes(id) ? 'Yes. Some travellers can also get it after landing. With an eVisa you know the answer before you fly.'
              : main === 'online' ? 'Yes. You need it before you fly. It is done online, from your phone.' : '');
    if (need) out.push([id === 'in' ? 'Who needs a visa for India?' : `Do Indians need a visa for ${name}?`, need]);
    if (own.stay || stays.length) {
      out.push(['How long can I stay?', own.stay ?? `${stays.length === 1 ? `Our visa is for ${stays[0]}. Your whole trip must fit in it.` : `We offer visas for ${either(stays)}. Choose the one that covers your whole trip.`}${europe ? ' It is never more than 90 days in any 180 days.' : ''}`]);
    }
    if (entries.has('single') && (entries.has('multiple') || entries.has('double'))) {
      out.push(['Single or multiple entry?', `Single is enough when you enter ${name} once. Going to another country in the middle and coming back? Then you need more than one entry.`]);
    }
    if (visas.some((v) => (v.adultPrice || v.price || 0) > 0)) {
      out.push(['Is the visa fee in your price?', `Yes. The price on this page covers the visa fee${visas.some((v) => v.adultVfsFee) ? ', the visa centre' : ''} and our work, with GST.`]);
    }
    if (own.when || ready) {
      out.push(['When should I start?', own.when ?? (europe
        ? `You can apply from 6 months to 15 days before the trip. It usually takes ${ready}, and visit dates fill up fast in summer.`
        : `It usually takes ${ready} once your papers are right. ${inPerson ? 'Start one to two months before the trip, visit dates can be full.' : 'Leave a few spare days before the flight.'}`)]);
    }
    if (real.length) {
      if (inPerson) {
        out.push(['Do I have to go in person?', own.visit ?? (europe ? 'Yes, once, for fingerprints and a photo. We book the time and give you the full file.' : 'For many visas, yes, once. We book the time and give you the full file.')]);
      } else if (main === 'online') {
        out.push(['Do I need a print of the visa?', 'Yes, carry one. Airline staff in India and the officer after landing can ask for it.']);
      }
      out.push(['What if the answer is no?', 'The visa fee is not returned. The government decides, not us. That is why we check every paper before it goes. We read the reason with you and tell you if a new try makes sense.']);
    }
    if (visas.length) {
      out.push(['Can my child travel with me?', arrival ? 'Yes. Every child needs their own passport and their own card.' : 'Yes, with their own passport and their own visa, also a baby. Add your child when you apply. We show the papers for each one.']);
    }
    return out.map(([question, answer]) => ({ question, answer }));
  }
}

class GuideError extends Error {}
export const isGuideError = (err: unknown): err is Error => err instanceof GuideError;

const text = (value: unknown, label: string, max: number, optional = false): string => {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s && !optional) throw new GuideError(`${label} is empty`);
  if (s.length > max) throw new GuideError(`${label} can be up to ${max} characters`);
  return s;
};
const rows = (value: unknown, max: number, label: string): Record<string, unknown>[] => {
  if (!Array.isArray(value) || value.length > max) throw new GuideError(`Add up to ${max} ${label}`);
  return value.map((x) => (x && typeof x === 'object' ? x : {}));
};

/** Checks one part written by staff, or throws an error worth showing. */
export const readPart: { [K in GuidePart]: (value: unknown) => Guide[K] } = {
  rules: (v) => rows(v, 12, 'rules').map((r) => ({ title: text(r.title, 'Rule', 80), text: text(r.text, 'Text of the rule', 300) })),
  places: (v) => {
    const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return {
      title: text(p.title, 'Title', 80, true),
      list: rows(p.list, 20, 'places').map((r) => ({ code: text(r.code, 'Code', 4, true).toUpperCase(), name: text(r.name, 'Place', 60) })),
      note: text(p.note, 'Note', 300, true),
    };
  },
  faqs: (v) => rows(v, 20, 'questions').map((r) => ({ question: text(r.question, 'Question', 160), answer: text(r.answer, 'Answer', 800) })),
};
