// What is special about a country, for travellers with an Indian passport. Checked in December 2026.
// Keys are flag codes (ISO 3166). Governments change these rules: staff can write their own text
// for any country under Countries, Website content.

type Rule = [title: string, text: string];
export interface OwnAnswers { need?: string; stay?: string; when?: string; visit?: string }

/** Schengen countries: the same rules for all of them. */
export const SCHENGEN = 'at be bg hr cz dk ee fi fr de gr hu is it lv li lt lu mt nl no pl pt ro si sk es se ch'.split(' ');

/** Short names where the country list has a long one. */
export const SHORT_NAMES: Record<string, string> = {
  ae: 'the UAE', gb: 'the UK', us: 'the USA', nl: 'the Netherlands', ph: 'the Philippines', cz: 'Czechia', ru: 'Russia', tz: 'Tanzania',
  kr: 'South Korea', md: 'Moldova', la: 'Laos', ci: 'the Ivory Coast', hk: 'Hong Kong', tr: 'Turkey',
};

/** Airports to land at, for visas made online. */
export const AIRPORTS: Record<string, [code: string, city: string][]> = {
  ae: [['DXB', 'Dubai'], ['AUH', 'Abu Dhabi'], ['SHJ', 'Sharjah'], ['RKT', 'Ras Al Khaimah']],
  th: [['BKK', 'Bangkok'], ['DMK', 'Bangkok'], ['HKT', 'Phuket'], ['CNX', 'Chiang Mai'], ['KBV', 'Krabi'], ['USM', 'Koh Samui']],
  vn: [['HAN', 'Hanoi'], ['SGN', 'Ho Chi Minh City'], ['DAD', 'Da Nang'], ['CXR', 'Nha Trang'], ['PQC', 'Phu Quoc Island'], ['HPH', 'Haiphong']],
  sg: [['SIN', 'Singapore']],
  au: [['SYD', 'Sydney'], ['MEL', 'Melbourne'], ['BNE', 'Brisbane'], ['PER', 'Perth'], ['ADL', 'Adelaide']],
  am: [['EVN', 'Yerevan']],
  az: [['GYD', 'Baku']],
  bh: [['BAH', 'Bahrain']],
  bt: [['PBH', 'Paro']],
  kh: [['KTI', 'Phnom Penh'], ['SAI', 'Siem Reap'], ['KOS', 'Sihanoukville']],
  eg: [['CAI', 'Cairo'], ['HRG', 'Hurghada'], ['SSH', 'Sharm El Sheikh'], ['LXR', 'Luxor']],
  et: [['ADD', 'Addis Ababa']],
  ge: [['TBS', 'Tbilisi'], ['BUS', 'Batumi'], ['KUT', 'Kutaisi']],
  id: [['DPS', 'Bali'], ['CGK', 'Jakarta'], ['SUB', 'Surabaya'], ['KNO', 'Medan']],
  il: [['TLV', 'Tel Aviv']],
  kz: [['ALA', 'Almaty'], ['NQZ', 'Astana']],
  ke: [['NBO', 'Nairobi'], ['MBA', 'Mombasa']],
  kg: [['BSZ', 'Bishkek'], ['OSS', 'Osh']],
  la: [['VTE', 'Vientiane'], ['LPQ', 'Luang Phabang'], ['PKZ', 'Pakse']],
  ma: [['CMN', 'Casablanca'], ['RAK', 'Marrakesh'], ['FEZ', 'Fez'], ['AGA', 'Agadir']],
  nz: [['AKL', 'Auckland'], ['CHC', 'Christchurch'], ['WLG', 'Wellington'], ['ZQN', 'Queenstown']],
  om: [['MCT', 'Muscat'], ['SLL', 'Salalah']],
  ph: [['MNL', 'Manila'], ['CEB', 'Cebu City'], ['CRK', 'Clark']],
  qa: [['DOH', 'Doha']],
  ru: [['SVO', 'Moscow'], ['DME', 'Moscow'], ['VKO', 'Moscow'], ['LED', 'St. Petersburg'], ['KZN', 'Kazan']],
  tw: [['TPE', 'Taoyuan'], ['KHH', 'Kaohsiung'], ['TSA', 'Taipei']],
  tj: [['DYU', 'Dushanbe'], ['LBD', 'Khujand']],
  tz: [['DAR', 'Dar es Salaam'], ['JRO', 'Kilimanjaro'], ['ZNZ', 'Zanzibar']],
  uz: [['TAS', 'Tashkent'], ['SKD', 'Samarkand']],
  zw: [['HRE', 'Harare'], ['VFA', 'Victoria Falls']],
  hk: [['HKG', 'Hong Kong']],
  my: [['KUL', 'Kuala Lumpur'], ['PEN', 'Penang'], ['BKI', 'Kota Kinabalu'], ['LGK', 'Langkawi']],
  lk: [['CMB', 'Colombo']],
  bj: [['COO', 'Cotonou']],
  bw: [['GBE', 'Gaborone'], ['MUB', 'Maun'], ['BBK', 'Kasane']],
  bf: [['OUA', 'Ouagadougou']],
  cm: [['DLA', 'Douala'], ['NSI', 'Yaoundé']],
  dj: [['JIB', 'Djibouti City']],
  ec: [['UIO', 'Quito'], ['GYE', 'Guayaquil']],
  gh: [['ACC', 'Accra']],
  gn: [['CKY', 'Conakry']],
  in: [['DEL', 'Delhi'], ['BOM', 'Mumbai'], ['BLR', 'Bengaluru'], ['MAA', 'Chennai'], ['HYD', 'Hyderabad'], ['CCU', 'Kolkata'], ['AMD', 'Ahmedabad'], ['COK', 'Kochi']],
  ci: [['ABJ', 'Abidjan']],
  jo: [['AMM', 'Amman'], ['AQJ', 'Aqaba']],
  ly: [['MJI', 'Tripoli'], ['BEN', 'Benina']],
  mg: [['TNR', 'Antananarivo'], ['NOS', 'Nosy Be']],
  mw: [['LLW', 'Lilongwe'], ['BLZ', 'Blantyre']],
  md: [['RMO', 'Chişinău']],
  mn: [['UBN', 'Ulaanbaatar']],
  mz: [['MPM', 'Maputo'], ['BEW', 'Beira']],
  mm: [['RGN', 'Yangon'], ['MDL', 'Mandalay'], ['NYT', 'Naypyitaw']],
  pg: [['POM', 'Port Moresby']],
  sc: [['SEZ', 'Mahe']],
  sl: [['FNA', 'Freetown']],
  sr: [['PBM', 'Paramaribo']],
  tg: [['LFW', 'Lomé']],
  ug: [['EBB', 'Entebbe']],
  zm: [['LUN', 'Lusaka'], ['LVI', 'Livingstone']],
};

/** Cities in India where papers for the embassy are given. */
export const SCHENGEN_CITIES = 'Delhi, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Ahmedabad, Pune';
export const CITIES: Record<string, string> = {
  gb: 'Delhi, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Ahmedabad, Pune, Chandigarh, Kochi',
  ca: 'Delhi, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Ahmedabad, Pune, Chandigarh',
  jp: 'Delhi, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Ahmedabad',
  za: 'Delhi, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Ahmedabad',
  ie: 'Delhi, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Ahmedabad',
  us: 'Delhi, Mumbai, Chennai, Kolkata, Hyderabad',
  kr: 'Delhi, Mumbai, Chennai, Kolkata',
  sa: 'Delhi, Mumbai, Chennai, Kolkata, Hyderabad, Kochi',
  cn: 'Delhi, Mumbai, Kolkata',
  bd: 'Delhi, Kolkata, Mumbai',
  tr: 'Delhi, Mumbai, Hyderabad',
  br: 'Delhi, Mumbai',
  ar: 'Delhi, Mumbai',
  mx: 'Delhi',
  dz: 'Delhi',
  tn: 'Delhi',
};

/** Yellow fever card: asked from everybody who lands there, or by India on the way back. */
export const FEVER = 'bj bf cm gh ci sl tg ug'.split(' ');
export const FEVER_BACK = 'ar br ec et gn ke sr'.split(' ');

/** Indians can also get a visa after landing here. */
export const ON_ARRIVAL = 'kh et id jo la mg mn sl tz zw'.split(' ');

/** Rules that only this country has, the important ones first. */
export const EXTRA: Record<string, Rule[]> = {
  ae: [
    ['Only one name on the passport?', 'The UAE can stop a passport with a single name. Show us the page before you book.'],
    ['Leave in time', 'Every day after your visa costs a fine. Want to stay on? Tell us early, we can ask for more days.'],
  ],
  th: [
    ['Arrival card online', 'Thailand wants an online card from every traveller. Fill it in the 3 days before you land.'],
  ],
  sg: [
    ['Arrival card online', 'Singapore wants an online card from every traveller. Fill it in the 3 days before you land.'],
  ],
  vn: [
    ['Choose where you enter', 'The form asks where you enter and leave. Plan this before we apply.'],
    ['Only Phu Quoc?', 'Flying straight to this island and staying there needs no visa for 30 days. For the rest of Vietnam you need one.'],
  ],
  id: [
    ['Arrival card online', 'Indonesia wants an online card from every traveller. Fill it in the 3 days before you land.'],
    ['Bali has a tourist fee', 'Bali takes a small fee from every visitor. Pay it online and keep the code.'],
  ],
  kh: [
    ['Arrival card online', 'Cambodia wants an online card from every traveller. Fill it in the 7 days before you land.'],
  ],
  ph: [
    ['Arrival card online', 'The Philippines wants an online card from every traveller. Fill it in the 3 days before you land.'],
  ],
  tw: [
    ['Arrival card online', 'Taiwan wants an online card from every traveller. Fill it in the 3 days before you land.'],
  ],
  kr: [
    ['Arrival card online', 'South Korea wants an online card from every traveller. Fill it in the 3 days before you land.'],
  ],
  hk: [
    ['Register before you fly', 'Indians fill a free online form first. Without the slip the airline can stop you.'],
    ['14 days, not more', 'The slip is good for short visits. For a longer stay you need a visa.'],
  ],
  cn: [
    ['Arrival card online', 'Fill it before you land. It saves time at the counter.'],
  ],
  jp: [
    ['A plan for each day', 'Write where you sleep and what you see, day by day. It must match your hotels and tickets.'],
  ],
  us: [
    ['Interview in person', 'You go to the consulate and answer a few questions yourself. We practise with you first.'],
    ['Form and answers must match', 'Say the same as in your form. Do not learn a story by heart.'],
  ],
  ca: [
    ['Fingerprints in person', 'You go to the visa centre once, for fingerprints and a photo. We book the time.'],
  ],
  ie: [
    ['Ireland is not Schengen', 'A Schengen visa does not work here, and an Irish visa does not work there.'],
    ['Fingerprints in person', 'You go to the visa centre once, for fingerprints and a photo. We book the time.'],
  ],
  gb: [
    ['Fingerprints in person', 'You go to the visa centre once, for fingerprints and a photo. We book the time.'],
    ['6 months at a time', 'Also with a visa for 2, 5 or 10 years, one visit can be 180 days at most.'],
  ],
  au: [
    ['Food in your bag?', 'Declare all food, seeds and wood on the card. The fines are high.'],
    ['Changing planes also counts', 'Most Indians need a visa even for a stop between two flights.'],
  ],
  nz: [
    ['Traveller form before you land', 'New Zealand wants an online declaration from everyone.'],
    ['Food in your bag?', 'Declare all food, seeds and wood. The fines are high.'],
  ],
  sa: [
    ['Not for Hajj', 'Hajj needs its own permit. Tell us if you want to go for Umrah.'],
  ],
  qa: [
    ['Health cover', 'Qatar wants travel health insurance for the days you stay.'],
    ['Hotel for every night', 'The booking must cover your whole stay.'],
  ],
  bh: [
    ['Bank papers count', 'The last 3 months are checked. Show us first.'],
  ],
  ge: [
    ['Insurance is a must', 'Georgia wants health and accident cover for your whole stay.'],
  ],
  az: [
    ['More than 15 days?', 'Then your address must be registered. Ask your hotel to do it when you check in.'],
  ],
  uz: [
    ['Keep your hotel slips', 'Hotels register you and give a slip. Keep them until you fly home.'],
  ],
  tj: [
    ['Going to the Pamir?', 'The mountain region needs its own permit. Tell us before we apply.'],
  ],
  ru: [
    ['Your bank cards may not work', 'Most cards from outside Russia do not work there. Carry cash and plan it well.'],
  ],
  il: [
    ['Many questions at the airport', 'This is normal. Answer calmly and keep your hotel and work papers near.'],
  ],
  la: [
    ['Not at every border', 'The eVisa works at the big airports and only some land borders. Tell us your route.'],
  ],
  bt: [
    ['A daily fee', 'Bhutan takes ₹1,200 a night from Indian visitors. Children pay less.'],
    ['Passport or voter card', 'Indians can enter with one of them. For a child, carry the birth certificate too.'],
  ],
  mm: [
    ['Read the travel advice', 'Check what the Indian government says about this country before you book anything.'],
    ['Only three airports', 'The eVisa works at Yangon, Mandalay and Nay Pyi Taw, and at a few land borders.'],
  ],
  ly: [
    ['Read the travel advice', 'Check what the Indian government says about this country before you book anything.'],
    ['Been to Israel?', 'Libya does not let you in with an Israeli stamp in the passport.'],
  ],
  bf: [
    ['Read the travel advice', 'Check what the Indian government says about this country before you book anything.'],
  ],
  bd: [
    ['Read the travel advice', 'Check what the Indian government says about this country before you book anything.'],
  ],
  et: [
    ['Land in Addis Ababa', 'The eVisa works only when you enter through Bole airport.'],
  ],
  ke: [
    ['No plastic bags', 'Plastic carry bags are not allowed in Kenya. Take them out of your luggage.'],
  ],
  tz: [
    ['No plastic bags', 'Plastic carry bags are not allowed. Take them out of your luggage.'],
    ['Going to Zanzibar?', 'The island wants its own travel insurance. It is bought online.'],
  ],
  za: [
    ['With a child?', 'Carry the full birth certificate with both names of the parents. One parent stays home? Then a signed letter too.'],
  ],
  sc: [
    ['Travel approval', 'Everyone needs it before the flight, also without a visa.'],
    ['Hotel for every night', 'Write a booked place for each night of the stay.'],
  ],
  tg: [
    ['Online form before landing', 'Togo wants a travel form from everyone. We do it with you.'],
  ],
  ci: [
    ['Land in Abidjan', 'The eVisa is given at the airport of Abidjan.'],
  ],
  ec: [
    ['Going to Galapagos?', 'The islands need an extra card. Register before the flight.'],
  ],
  mx: [
    ['US visa in your passport?', 'With a valid visa of the US, Canada, Japan, the UK or Schengen you may need no Mexican one. Show us first.'],
  ],
  ar: [
    ['US visa in your passport?', 'With a valid US visa you may need no Argentine one. Show us first.'],
  ],
  tr: [
    ['Who can take the eVisa', 'Only people with a valid visa or residence of the US, UK, Ireland or a Schengen country.'],
  ],
  in: [
    ['Arrival card online', 'Foreign visitors fill it in the 3 days before they land.'],
    ['Fingerprints after landing', 'They are taken at the airport. Keep a print of the eVisa with you.'],
  ],
};

/** Our own answers to the usual questions. need: do Indians need a visa. */
export const ANSWERS: Record<string, OwnAnswers> = {
  ae: { need: 'Yes, before you fly. Some people with a valid US, UK or EU visa or residence can get one after landing. Tell us if you have one.' },
  th: { need: 'Not for a short holiday. Up to 30 days you need no visa, only the online arrival card. For a longer stay take the eVisa.' },
  vn: { need: 'Yes, you need an eVisa. Only the island Phu Quoc is free for 30 days, when you fly straight there and stay there.' },
  ph: { need: 'Not for a holiday of up to 14 days. With a valid visa of the US, UK, Canada, Australia, Japan, Singapore or Schengen it can be 30 days. For a longer stay take the eVisa.' },
  kz: { need: 'Not for a trip of up to 14 days. For a longer stay you need a visa.' },
  uz: { need: 'The rule changed in 2026. A trip of up to 30 days may need no visa now. Tell us your dates and we check it before you pay.' },
  qa: { need: 'A holiday of up to 30 days may need no visa when your return ticket and a hotel for the whole stay are booked. Tell us your dates and we check it first.' },
  hk: { need: 'No visa for up to 14 days. But you must register online before you fly. We do it for you.' },
  lk: { need: 'You need an online travel approval, called ETA. The government takes no fee from Indians for a holiday of 30 days.' },
  ke: { need: 'You need an online travel approval, called eTA, before you fly. It is not a visa, but without it you cannot board.' },
  sc: { need: 'No visa, but everyone needs an online travel approval before the flight.' },
  bt: { need: 'No visa. You need an entry permit, and we apply for it before you go.' },
  za: { need: 'Yes. South Africa has also started an online approval for some airports. Tell us your route and we choose the right one.' },
  ge: { need: 'Yes, an eVisa. With a valid visa or residence of the US, UK, a Schengen country and some others you may enter without one. Show it to us first.' },
  am: { need: 'Yes, an eVisa. With a valid visa or residence of the US, UK, EU and some others you may get one after landing.' },
  bh: { need: 'Yes. Some people with a visa of the US, UK, Schengen, Saudi Arabia or the UAE can get one after landing.' },
  om: { need: 'Yes. With a valid visa or residence of the US, UK, Canada, Australia, Japan or Schengen you may get 14 days after landing. Show it to us first.' },
  tw: { need: 'Yes. With a visa or residence of the US, UK, Canada, Australia, Japan, New Zealand or Schengen, a free online approval for 14 days may be enough.' },
  md: { need: 'Yes. With a valid visa or residence of the EU, UK, US or Canada you may enter without one. Show it to us first.' },
  mx: { need: 'Yes, but a valid visa of the US, Canada, Japan, the UK or a Schengen country can take its place. Show it to us first.' },
  ar: { need: 'Yes, but with a valid US visa you may enter without one. Show it to us first.' },
  tr: { need: 'Yes. With a valid visa or residence of the US, UK, Ireland or a Schengen country you can take the eVisa. All others need the sticker visa.' },
  ie: { need: 'Yes, an Irish one. A Schengen visa does not work here. Some short UK visas also work for Ireland, ask us if you have one.' },
  tn: { need: 'Yes. Groups with a travel company may have easier rules. Tell us how many you are.' },
  us: { need: 'Yes. You fill a long form and go for an interview.', when: 'As early as you can. Interview dates can be months away, and we look for the first free one.', visit: 'Yes. Most people go for fingerprints and an interview. We book both and practise the questions with you.' },
  gb: { need: 'Yes, before you travel. A Schengen visa does not work here.', stay: 'Up to 180 days on each visit, also with a visa for 2, 5 or 10 years.', visit: 'Yes, once, for fingerprints and a photo. We book the time.' },
  ca: { need: 'Yes, before you travel.', visit: 'Yes, once, if you gave no fingerprints for Canada in the last 10 years. We book the time.' },
  in: { need: 'Travellers with a foreign passport. Indian citizens do not need one.' },
};

/** Malaysia ends its visa-free stay for Indians on 1 January 2027, so its text follows the date. */
export const MALAYSIA_CHANGES = '2027-01-01';
export const malaysia = (today: string): { extra: Rule[]; answers: OwnAnswers } => {
  const card: Rule = ['Arrival card online', 'Malaysia wants an online card from every traveller. Fill it in the 3 days before you land.'];
  return today >= MALAYSIA_CHANGES
    ? { extra: [['A visa before you fly', 'Since 1 January 2027 Indians need a visa before they fly. The old visa-free stay has ended.'], card], answers: { need: 'Yes, before you fly. The visa-free stay for Indians ended on 31 December 2026.' } }
    : { extra: [['New from 1 January 2027', 'Malaysia has said that Indians need a visa before they fly from this day. Until then a short holiday needs none.'], card], answers: { need: 'Until 31 December 2026 a holiday of up to 30 days needs no visa, only the arrival card. From 1 January 2027 Malaysia asks Indians for a visa before they fly. Ask us before you book.' } };
};
