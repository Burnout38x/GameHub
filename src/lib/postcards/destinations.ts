import { seeded, shuffled } from '@/lib/live/types';
import type { Destination } from './types';

type Entry = [id: string, clue: string, title: string, start: string, build: string, talk: string];
function collection(activity: string, entries: Entry[]): Destination[] {
  return entries.map(([id, clue, title, start, build, talk]) => ({ id, clue, title, start, build, talk, activity }));
}

export const destinations = [
  ...collection('Invent something', [
    ['cafe','A menu for rainy weather','The Rain Café','Invent a drink for a day when nothing goes to plan. Give it a name and one unexpected ingredient.','Write the sentence a regular would say when ordering this drink for someone they love.','What actually helps when one of you has had that kind of day?'],
    ['shop','A shop with peculiar opening hours','After Midnight','Open a shop that only appears after midnight. What ordinary thing does it sell?','Invent the reason your first customer needs it tonight.','Which late-night conversation would you love to have again?'],
    ['pockets','A curious invention with tiny buttons','Pocket Workshop','Invent a pocket-sized gadget that makes one shared chore more fun.','Give it a surprising flaw and invent your two-person workaround.','Which boring chore is already nicer when you do it together?'],
    ['parade','A float in search of a festival','The Small Wins Parade','Choose a tiny everyday victory worthy of a parade. Describe the float.','Invent a chant the two of you could shout as it passes.','What small win from this week deserves a cheer?'],
    ['stationery','A counter full of blank labels','The Feeling Shop','Name a feeling you get around your partner that deserves its own word.','Write a dictionary example that puts the new word into a scene.','When did you last recognise that feeling in real life?'],
    ['hotel','A room key with two ribbons','One-Room Hotel','Design a hotel room around a tiny luxury you would both enjoy.','Invent a room-service request that could only be made in this hotel.','Which little luxury could you recreate at home?'],
  ]),
  ...collection('Put on a show', [
    ['radio','A microphone with a red light','Midnight Radio','Say your best late-night presenter voice aloud, then write the opening line of your imaginary radio show.','Invent a caller and write their gloriously specific dedication.','What song would you dedicate to each other tonight, and why?'],
    ['cinema','A marquee with one bulb flickering','The Corner Cinema','Pitch a ridiculous film based on something you two did recently. Give it a title.','Write the dramatic trailer line that might actually sell a ticket.','Which detail from the real event belongs in the film?'],
    ['weather','A forecast for a very small place','Kitchen Weather','Read a weather report for your kitchen as if dinner were a major storm. Write the headline.','Deliver the field reporter’s update from beside the fridge.','Which everyday moment would make the funniest live broadcast?'],
    ['museum','A velvet rope round an ordinary object','Museum After Hours','Turn a nearby object into a museum treasure. Write its fancy exhibit label.','Give the tour guide a secret story about how it arrived.','What everyday thing of yours really does have a story worth keeping?'],
    ['audition','A stage with only two chairs','The Tiny Audition','Invent a new job for a household object and write its opening audition line.','As the casting director, give it a very specific reason it got the part.','What unusual talent have you noticed in each other?'],
    ['jingle','A studio booking for one take','The Jingle Factory','Make up the first line of a jingle for something you two often say. Sing it or type it.','Give the jingle its last line and a sound effect.','When did that phrase become yours?'],
  ]),
  ...collection('Make a scene', [
    ['platform','A ticket with no return time','Platform Nine Minutes Late','A train is leaving for an invented town. Name the town and the one reason you want to go.','Write the first thing you find together outside its station.','What makes somewhere new feel welcoming to each of you?'],
    ['market','Two stalls and a single coin','Lantern Market','Invent the strangest thing a friendly vendor will trade for one coin.','Describe how the two of you use it before the market closes.','Which unusual purchase have you actually enjoyed?'],
    ['library','A ribbon sticking out of a book','The Wandering Library','Invent the title of a book that only opens when two people hold it.','Write the first sentence you discover inside.','What is a story you tell differently when you tell it together?'],
    ['harbour','An unclaimed parcel by the water','Last Ferry Home','Choose a harmless object inside a parcel that washed onto the pier.','Write a message from its owner explaining how it got there.','What would you put in a time capsule for yourselves?'],
    ['bakery','A paper bag still warm to the touch','Sunday Bakery','Name a pastry inspired by a happy memory. Describe one flavour.','Write the baker’s little card explaining why it comes in pairs.','Which taste or smell takes you straight back to a particular day?'],
    ['roof','A telescope pointed at a blank sky','Rooftop Observatory','Connect a few imaginary stars into the shape of something familiar to you both.','Name the constellation and invent its one-sentence legend.','What moment would you put in the sky to remember?'],
  ]),
  ...collection('Design a ritual', [
    ['map','An empty square on a neighbourhood map','The Five-Minute Holiday','Invent a holiday you could take without leaving the room. Name your destination.','Design its opening ritual using just a gesture or a sound.','When could you both use a five-minute holiday?'],
    ['kiosk','A kiosk that lends out minutes','The Time Window','Claim fifteen imaginary free minutes. Write what you want those minutes to feel like.','Build a two-person ritual that fits those minutes, with a clear beginning and ending.','What would make it easy to try that once this week?'],
    ['bench','A park bench with a brass plaque','The Listening Bench','Give this bench one rule that makes a conversation feel easier.','Invent the question carved underneath it for the next two visitors.','Which part of that rule would you like to take home?'],
    ['arcade','A token with a smiling face','The Compliment Arcade','Invent an arcade machine that takes compliments as tokens. Write its name.','Give the first player a prize that costs nothing.','What compliment has stayed with you longer than you expected?'],
    ['clock','A clock with a spare hand','The Spare Hour','Name a new hour between two existing hours and say what it is for.','Invent the sound or signal that announces it in your house.','What would you like to make more time for together?'],
    ['booth','A photo booth with the camera missing','The Invisible Photo Booth','Describe one silly pose for an imaginary photo. Try it if you like.','Write the caption you would put under the picture twenty years from now.','Which old photo would you happily recreate?'],
  ]),
];
export const destinationById = new Map(destinations.map(d => [d.id, d]));

/** Offer every ticket once before reshuffling. Keep both options different within a trip. */
export function planTrip(stops: number, prior: string[], seed: number) {
  const slots = stops * 2;
  if (!Number.isInteger(slots) || slots < 2 || slots > destinations.length) throw new RangeError('Invalid trip length.');
  const random = seeded(seed);
  const seen = new Set(prior.filter(id => destinationById.has(id)));
  const route: string[] = [];
  while (route.length < slots) {
    if (seen.size === destinations.length) seen.clear();
    const options = shuffled(destinations.filter(d => !seen.has(d.id) && !route.includes(d.id)), random);
    const last = destinationById.get(route[route.length - 1]);
    const pick = (route.length % 2 && options.find(d => d.activity !== last?.activity)) || options[0];
    route.push(pick.id);
    seen.add(pick.id);
  }
  return { route, seen: [...seen] };
}
