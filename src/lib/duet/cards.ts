import { seeded, shuffled } from '@/lib/live/types';

export const themes = ['Romance', 'Everyday life', 'Out & about', 'Little adventures', 'Looking out', 'Wild cards'] as const;
export type Theme = typeof themes[number];
export interface DuetCard { id: string; theme: Theme; question: string; followUp: string }

// Stable IDs let rematches remember cards even when a new one joins the pack.
function pack(theme: Theme, prefix: string, rows: [string, string, string][]): DuetCard[] {
  return rows.map(([key, question, followUp]) => ({ id: prefix + '-' + key, theme, question, followUp }));
}

export const cards = [
  ...pack('Romance', 'love', [
    ['romantic', 'Who is the more romantic one?', 'What little thing did they do that made you pick them?'],
    ['receipt', 'Who would keep a receipt from your first date?', 'What tiny souvenir would you both save?'],
    ['dance', 'Who would start a slow dance in the kitchen?', 'Which song would get the other person to join in?'],
    ['note', 'Who would hide a love note in a jacket pocket?', 'What would the first line say?'],
    ['playlist', 'Who could tell your story with five songs?', 'Which song has to open the playlist?'],
    ['recreate', 'Who would recreate your first date at home?', 'Which detail would give the surprise away?'],
    ['rain', 'Who would turn a rained-out date into something better?', 'What would your backup date be?'],
    ['flowers', 'Who would buy flowers on an ordinary Tuesday?', 'What everyday surprise feels like flowers to you?'],
    ['goodnight', 'Who would stay on the phone until the other fell asleep?', 'What is your favourite way to say goodnight?'],
    ['calendar', 'Who remembers the date of a tiny first?', 'Which first deserves its own anniversary?'],
    ['nickname', 'Who would accidentally use a pet name in public?', 'Where did that nickname come from?'],
    ['letter', 'Who would write a whole page in a birthday card?', 'Which line from an old message stayed with you?'],
  ]),
  ...pack('Everyday life', 'home', [
    ['snack', 'Who would insist they want no chips, then steal a handful?', 'Which snack always needs a second portion?'],
    ['laundry', 'Who finds forgotten money when doing laundry?', 'What is the best thing you found in a pocket?'],
    ['recipe', 'Who reads the recipe only after something goes wrong?', 'Which kitchen experiment actually worked?'],
    ['blanket', 'Who ends up with most of the blanket?', 'What would an honest blanket treaty say?'],
    ['directions', 'Who reads all the instructions before opening the box?', 'What have you built together?'],
    ['leftovers', 'Who would turn yesterday’s leftovers into a whole new dish?', 'What would you name their signature meal?'],
    ['errands', 'Who turns a quick errand into a two-hour outing?', 'Which detour was worth it?'],
    ['mug', 'Who has a favourite mug and notices when it is missing?', 'Which everyday object feels especially yours?'],
    ['film', 'Who falls asleep halfway through the film they chose?', 'Which film deserves a second attempt?'],
    ['keys', 'Who remembers exactly where the spare keys live?', 'What is your household’s most mysterious hiding place?'],
    ['alarms', 'Who sets several alarms five minutes apart?', 'What finally gets each of you out of bed?'],
    ['lists', 'Who adds a task to a list after finishing it?', 'Which tiny win deserves a tick today?'],
  ]),
  ...pack('Out & about', 'out', [
    ['stranger', 'Who becomes friends with a stranger in a long queue?', 'What opening line would they use?'],
    ['karaoke', 'Who grabs the karaoke mic first?', 'Which song are you signing them up for?'],
    ['goodbye', 'Who takes half an hour to say goodbye at a party?', 'Who usually starts the second goodbye?'],
    ['table', 'Who asks for the table with the better view?', 'What view would be worth waiting for?'],
    ['menu', 'Who orders the dish neither of you can pronounce?', 'What surprise order won you over?'],
    ['dancefloor', 'Who gets a whole table onto the dance floor?', 'What would get the last person up?'],
    ['dog', 'Who learns the dog’s name before the owner’s?', 'Which animal would stop you both in your tracks?'],
    ['photos', 'Who offers to take the group photo and ends up in none?', 'Which photo of you two needs a frame?'],
    ['names', 'Who remembers the name of someone you met years ago?', 'Where did you last run into someone unexpectedly?'],
    ['bargain', 'Who leaves a market with the better bargain?', 'What purchase still makes you smile?'],
    ['toast', 'Who gives an unplanned toast that makes everyone laugh?', 'How would they introduce you in one line?'],
    ['host', 'Who makes sure the quiet guest gets a word in?', 'Who made you feel welcome somewhere new?'],
  ]),
  ...pack('Little adventures', 'go', [
    ['train', 'Who would pick a train stop just because its name sounds interesting?', 'What would you hope to find there?'],
    ['pack', 'Who packs for a weekend as if you are leaving for a month?', 'Which unlikely item has actually saved the day?'],
    ['map', 'Who spots a shortcut that becomes the scenic route?', 'What did you discover the last time you got lost?'],
    ['sunrise', 'Who would wake you both up for a holiday sunrise?', 'Where would you want to watch one?'],
    ['language', 'Who learns a handful of phrases before a trip?', 'Which phrase would you learn first?'],
    ['class', 'Who would sign you both up for a class on a whim?', 'What would you both be happily terrible at?'],
    ['camp', 'Who would volunteer to pitch the tent?', 'What comfort from home would you bring camping?'],
    ['detour', 'Who would stop the car for a handwritten roadside sign?', 'What would the sign have to promise?'],
    ['concert', 'Who would book a concert before figuring out the journey?', 'Which artist is worth the trip?'],
    ['picnic', 'Who could put together a picnic in ten minutes?', 'What absolutely has to go in the basket?'],
    ['souvenir', 'Who brings back something wonderfully impractical from a trip?', 'Where would you display it?'],
    ['planner', 'Who has a rainy-day plan for the rainy-day plan?', 'When did a backup plan beat the original?'],
  ]),
  ...pack('Looking out', 'care', [
    ['quiet', 'Who notices first when the other has gone quiet?', 'How do you like someone to check in?'],
    ['water', 'Who brings a glass of water without being asked?', 'Which small gesture makes your day easier?'],
    ['pep', 'Who gives the pep talk before a big moment?', 'What words do you like hearing before you begin?'],
    ['repair', 'Who breaks the silence after a silly argument?', 'What helps you two start talking again?'],
    ['comfort', 'Who knows the exact comfort meal for a rough day?', 'What would the menu say tonight?'],
    ['cheer', 'Who cheers the loudest for the other person’s small wins?', 'What recent win deserves another cheer?'],
    ['medicine', 'Who shows up with soup and a whole bag of supplies?', 'What do you actually want when you feel under the weather?'],
    ['listen', 'Who remembers a passing comment weeks later?', 'What felt good to have remembered?'],
    ['umbrella', 'Who gives the other person the dry side of the umbrella?', 'When did sharing something small mean a lot?'],
    ['space', 'Who can tell when the other needs a little space?', 'How do you signal that you are ready for company?'],
    ['laugh', 'Who can rescue a bad afternoon with one ridiculous joke?', 'Which inside joke still works every time?'],
    ['charge', 'Who plugs in the other person’s phone before bed?', 'What is a favour you usually forget to thank them for?'],
  ]),
  ...pack('Wild cards', 'wild', [
    ['detective', 'Who would solve the mystery halfway through the film?', 'Which clue would give it away?'],
    ['mascot', 'Who would volunteer to wear the giant mascot costume?', 'What would their signature move be?'],
    ['moon', 'Who would enter a competition to name a moon?', 'Which name would you submit together?'],
    ['escape', 'Who would find the hidden door in an escape room?', 'Who would still be trying the first padlock?'],
    ['plant', 'Who would give every houseplant a dramatic backstory?', 'What is the fern hiding?'],
    ['band', 'Who would start a band after one good karaoke night?', 'What would your duo be called?'],
    ['button', 'Who would press the mysterious button in a game show?', 'What prize would make it worth pressing?'],
    ['bookshop', 'Who would adopt the cat that lives in a bookshop?', 'What literary name would suit it?'],
    ['alien', 'Who would try to explain flirting to a friendly alien?', 'What example would they use?'],
    ['costume', 'Who would spend all weekend making matching costumes?', 'What duo would you dress as?'],
    ['museum', 'Who could invent a convincing story about a mystery museum object?', 'What ordinary item belongs in your own museum?'],
    ['radio', 'Who would be better at hosting a midnight radio show?', 'What would you call in to request?'],
  ]),
];
export const byId = new Map(cards.map(card => [card.id, card]));

/** Draw across themes without reusing a card until the current pack has run out. */
export function deal(count: number, previous: string[], seed: number) {
  if (!Number.isInteger(count) || count < 1 || count > cards.length) throw new RangeError('Choose a valid deck size.');
  const random = seeded(seed);
  const deck: string[] = [];
  const seen = new Set(previous.filter(id => byId.has(id)));
  let lastTheme: Theme | undefined;
  while (deck.length < count) {
    if (seen.size === cards.length) seen.clear();
    const available = shuffled(cards.filter(card => !seen.has(card.id) && !deck.includes(card.id)), random);
    const order = shuffled(themes, random).sort((a, b) => Number(a === lastTheme) - Number(b === lastTheme));
    for (const theme of order) {
      const card = available.find(card => card.theme === theme);
      if (!card) continue;
      deck.push(card.id);
      seen.add(card.id);
      lastTheme = theme;
      if (deck.length === count) break;
    }
  }
  return { deck, seen: [...seen] };
}
