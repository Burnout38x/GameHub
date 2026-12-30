// Keep the answers and all unopened hints out of browser bundles.
import { shuffled } from '../live/types';

export type Animal = { name: string; aliases: string[]; hints: string[] };
function card(names: string, ...hints: string[]): Animal {
  const [name, ...aliases] = names.split('|');
  return { name, aliases, hints };
}
const familiar = [
  card(
    'Elephant',
    'My family remembers the way to water.',
    'I can hear calls too low for you to hear.',
    'Mud protects my skin from the sun.',
    'I pick up food with my long trunk.',
  ),
  card(
    'Giraffe',
    'I eat where others cannot reach.',
    'My markings are unique.',
    'I spread my front legs wide to drink.',
    'I am the tallest living land animal.',
  ),
  card(
    'Zebra',
    'Running with friends makes me hard to follow.',
    'I spend much of my day grazing.',
    'I have hooves and a short upright mane.',
    'I wear black and white stripes.',
  ),
  card(
    'Lion',
    'I rest for much of the day.',
    'My voice carries across the savanna.',
    'My family hunts together in a pride.',
    'An adult male often wears a large mane.',
  ),
  card(
    'Cheetah',
    'I work best in short bursts.',
    'My long tail helps me turn.',
    'Two dark lines run down my face.',
    'I am the fastest runner on land.',
  ),
  card(
    'Crocodile|croc',
    'I grow a new tool whenever I lose one.',
    'I can wait almost completely underwater.',
    'A lower tooth shows when my jaws are closed.',
    'I am a large armoured reptile in the Nile.',
  ),
  card(
    'Ostrich',
    'I can cover a lot of ground.',
    'My eyes are bigger than my brain.',
    'I have feathers, two toes per foot and cannot fly.',
    'I lay the largest egg of any living bird.',
  ),
  card(
    'Gorilla',
    'Leaves and stems make up much of my diet.',
    'I sleep in a nest that I build myself.',
    'I walk on my knuckles.',
    'The adult male of my great ape family is a silverback.',
  ),
  card(
    'Hippopotamus|hippo|hippos',
    'I travel familiar paths at night.',
    'I graze on land after dark.',
    'I spend the day in rivers, with ears and eyes near the surface.',
    'My name means river horse.',
  ),
  card(
    'Rhinoceros|rhino|rhinos',
    'I can run surprisingly fast for my size.',
    'My eyesight is weaker than my sense of smell.',
    'I have three toes on each foot.',
    'One or two horns grow on my nose.',
  ),
  card(
    'Penguin',
    'I wear similar colours to a formal dinner guest.',
    'I am more graceful in water than on land.',
    'I use wings like flippers.',
    'I am a flightless seabird that waddles on two feet.',
  ),
  card(
    'Dolphin',
    'I can have a signature sound.',
    'I travel with others in a pod.',
    'I locate prey using echoes.',
    'I am a playful marine mammal with a blowhole and often a beak-like snout.',
  ),
  card(
    'Octopus|octopi|octopuses',
    'I can get out of very tight spaces.',
    'I have blue blood and three hearts.',
    'I change colour and can release ink.',
    'I have eight arms lined with suckers.',
  ),
  card(
    'Owl',
    'I can approach almost silently.',
    'My eyes face forward.',
    'I turn my head a long way to look around.',
    'I am a bird of prey famous for my hoot.',
  ),
  card(
    'Rabbit|bunny|bunnies',
    'My front teeth never stop growing.',
    'Some of us live together in warrens.',
    'My hind legs are built for hopping.',
    'I have long ears and a little powder-puff tail.',
  ),
  card(
    'Kangaroo',
    'I use my tail to help me balance.',
    'I am native to Australia.',
    'My baby is called a joey.',
    'I hop on strong hind legs and carry my young in a pouch.',
  ),
  card(
    'Camel',
    'I can cope with dramatic changes in temperature.',
    'I can close my nostrils against blowing sand.',
    'My wide feet spread my weight on soft ground.',
    'I store fat in one or two humps.',
  ),
  card(
    'Butterfly|butterflies',
    'I taste with my feet.',
    'My body changes completely as I grow.',
    'My wings are covered with tiny scales.',
    'I emerge from a chrysalis after life as a caterpillar.',
  ),
  card(
    'Honeybee|honey bee|bee|bees',
    'I can give directions without a map.',
    'My dance tells my sisters where to find food.',
    'I build hexagons from wax.',
    'I make honey in a hive.',
  ),
  card(
    'Peacock|peafowl',
    'I make a loud call that carries a long way.',
    'I sleep in trees.',
    'I display many eye-like spots to attract attention.',
    'I fan out a long train of shimmering feathers.',
  ),
  card(
    'Chameleon',
    'I can look in two directions at once.',
    'My feet grip branches like little pincers.',
    'I shoot out a sticky tongue to catch insects.',
    'I am a lizard famous for changing colour.',
  ),
  card(
    'Tortoise',
    'Some of us live for over a century.',
    'I live on land and move slowly.',
    'My ribs form part of my protection.',
    'I am a reptile with a domed shell and sturdy legs.',
  ),
  card(
    'Spider',
    'I feel tiny vibrations through my feet.',
    'I make a material stronger than it looks.',
    'I spin silk and some of us set traps with it.',
    'I have eight legs and no antennae.',
  ),
  card(
    'Bat|bats',
    'I am often active as daylight fades.',
    'My young drink milk.',
    'Many of us hunt with echoes and sleep upside down.',
    'I am the only mammal capable of sustained powered flight.',
  ),
];
const elusive = [
  card(
    'Pangolin|scaly anteater',
    'I follow an invisible trail to my food.',
    'I have no teeth and a very long tongue.',
    'I curl into a ball when threatened.',
    'I am the only mammal covered in overlapping keratin scales.',
  ),
  card(
    'Okapi',
    'My markings help me disappear in broken light.',
    'I live in the rainforests of the Democratic Republic of the Congo.',
    'My tongue can reach my ears.',
    'My legs look like a zebra’s but my closest living relative is the giraffe.',
  ),
  card(
    'Axolotl',
    'I can replace more than a lost limb.',
    'In the wild I live in waterways in Mexico City.',
    'I keep features of my younger self as an adult.',
    'I am a salamander with feathery external gills.',
  ),
  card(
    'Platypus|duck billed platypus',
    'I shut out several senses to find a meal.',
    'I can detect electric signals underwater.',
    'I am an egg-laying mammal from Australia.',
    'I have a duck-like bill and a broad flat tail.',
  ),
  card(
    'Fennec fox|fennec',
    'Most of my work happens after sunset.',
    'Hair on the soles of my feet protects me from heat.',
    'I am the smallest wild member of the dog family.',
    'I am a tiny Saharan fox with enormous ears.',
  ),
  card(
    'Aardvark',
    'Other animals move into the homes I leave behind.',
    'I dig in Africa after dark.',
    'My name comes from words for earth pig.',
    'I have long rabbit-like ears and open termite mounds with strong claws.',
  ),
  card(
    'Mantis shrimp|stomatopod',
    'I can see patterns of light you cannot.',
    'I live in marine burrows.',
    'Some of us strike fast enough to make bubbles collapse.',
    'I am a crustacean famous for club-like punching limbs.',
  ),
  card(
    'Narwhal',
    'Most of my world is cold and dark.',
    'I spend my life in Arctic waters.',
    'I am related to the beluga.',
    'One long spiral tooth gives me the nickname unicorn of the sea.',
  ),
  card(
    'Meerkat|suricate',
    'I take turns keeping watch.',
    'My family lives in burrows in southern Africa.',
    'I belong to the mongoose family.',
    'I stand upright with dark patches around my eyes as a sentry.',
  ),
  card(
    'Cuttlefish',
    'I can send two different signals at the same time.',
    'My pupils look like the letter W.',
    'An internal shell helps me control buoyancy.',
    'I am a colour-changing relative of squid with a cuttlebone.',
  ),
  card(
    'Capybara',
    'I am comfortable sharing space with many neighbours.',
    'My eyes, nose and ears sit high on my head.',
    'I graze beside water in South America.',
    'I am the largest living rodent.',
  ),
  card(
    'Cassowary',
    'I help forests grow by spreading seeds.',
    'I live in New Guinea and parts of Australia.',
    'I am a large flightless bird with a dangerous inner claw.',
    'I have a blue neck and a helmet-like casque on my head.',
  ),
  card(
    'Wombat',
    'I am built to back into tight spaces.',
    'My pouch opens towards my rear.',
    'I am a stocky Australian marsupial that digs tunnels.',
    'My droppings are famously cube-shaped.',
  ),
  card(
    'Echidna|spiny anteater',
    'I pick up faint signals with my nose.',
    'I dig quickly when danger approaches.',
    'I lay eggs but feed my young milk.',
    'I am a spiny mammal with a long snout for ants.',
  ),
  card(
    'Slow loris|loris',
    'My movements are deliberately quiet.',
    'I live in trees in Asia.',
    'I have large eyes and a strong grip.',
    'I am a slow-moving primate with a venomous bite.',
  ),
  card(
    'Orca|killer whale',
    'My relatives have a local dialect.',
    'Our hunting techniques pass through generations.',
    'I have a tall dorsal fin and black and white markings.',
    'I am the largest member of the dolphin family.',
  ),
  card(
    'Kingfisher',
    'I spend a lot of time watching from one spot.',
    'Many of us nest in tunnels in banks.',
    'My long bill can catch a meal just below the surface.',
    'I am a bird famous for diving from a perch to catch fish.',
  ),
  card(
    'Hornbill',
    'My partner can bring meals through a narrow gap.',
    'In many species the female seals herself inside a tree cavity.',
    'I am a tropical bird with a large curved beak.',
    'I often carry a hollow casque above my bill.',
  ),
  card(
    'Manatee|sea cow',
    'I move slowly but travel long distances.',
    'My teeth are replaced from the back as they wear out.',
    'I am an aquatic mammal that grazes on vegetation.',
    'I have a rounded paddle tail and live in waters including West Africa.',
  ),
  card(
    'Hyena|spotted hyena',
    'I can digest a part of a meal others leave behind.',
    'The females in my clan usually outrank males.',
    'My strong jaws crush bones.',
    'My spotted species makes a call that sounds like laughter.',
  ),
  card(
    'Flamingo',
    'What I eat changes how I look.',
    'I feed with my bill upside down.',
    'I rest on one leg in shallow water.',
    'Pigments in my food turn my feathers pink.',
  ),
  card(
    'Pufferfish|blowfish|puffer fish',
    'When I am frightened, I take in more than I need.',
    'My teeth form a beak.',
    'Some of us carry a powerful toxin.',
    'I swallow water to inflate into a ball.',
  ),
  card(
    'Hummingbird',
    'I burn through fuel at a remarkable rate.',
    'My wings trace a figure of eight.',
    'I feed on nectar and can fly backwards.',
    'My name comes from the sound of my rapid wingbeats.',
  ),
  card(
    'Seahorse',
    'I hold onto things when a current gets strong.',
    'My eyes can move independently.',
    'The male carries the developing young in a pouch.',
    'I am an upright fish with a curled tail and an equine profile.',
  ),
];

export const animalCards = [...familiar, ...elusive];
const normalize = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^(an?|the)\s+/, '')
    .replace(/[\s-]+/g, '');
export function matchesAnimal(animal: Animal, guess: string) {
  const key = normalize(guess);
  return [animal.name, ...animal.aliases].some((name) => normalize(name) === key || normalize(name) + 's' === key);
}
export function dealAnimals(hard: boolean, count: number, random: () => number) {
  return shuffled(hard ? elusive : familiar, random)
    .slice(0, count)
    .map((a) => a.name);
}
export function animalHints(animal: Animal, misses: number, hard: boolean, seats: number) {
  const pass = Math.floor(misses / Math.max(1, seats));
  const count = Math.min(animal.hints.length, (hard ? 1 : 2) + pass);
  const letters = animal.name.toUpperCase();
  const reveal = Math.max(0, pass - (hard ? 3 : 2));
  const mask =
    hard && !reveal ? '' : letters.replace(/[A-Z]/g, (c, i) => (i < Math.min(letters.length - 1, reveal) ? c : '_'));
  return { clues: animal.hints.slice(0, count), mask };
}
