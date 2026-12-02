export interface Novel {
  id: number;
  title: string;
  author: string;
  category: string;
  description: string;
  progress: number;
  chapters: number;
  rating: string;
  color: string;
  coverImage: any;
  sampleExcerpt: string;
}

export const NOVELS: Novel[] = [
  { id: 1, title: 'The Silent Promise', author: 'Clara Vance', category: 'Romance', description: 'Two estranged childhood friends reunite in a coastal town.', progress: 68, chapters: 42, rating: '4.8', color: '#e11d48', coverImage: require('../assets/covers/the-silent-promise.jpg'), sampleExcerpt: 'The harbor lights flickered across the water as Elena unfolded the weathered letter.' },
  { id: 2, title: 'Beneath the Moonlight', author: 'Julian Mercer', category: 'Mystery', description: 'An archivist uncovers midnight letters in a historic library.', progress: 35, chapters: 30, rating: '4.7', color: '#4f46e5', coverImage: require('../assets/covers/beneath-the-moonlight.jpg'), sampleExcerpt: 'Every clock in the reading room stopped at eleven.' },
  { id: 3, title: 'A Thousand Tomorrows', author: 'Mei Lin Tan', category: 'Drama', description: 'A sweeping family saga across Penang and Kuala Lumpur.', progress: 82, chapters: 56, rating: '4.9', color: '#0d9488', coverImage: require('../assets/covers/a-thousand-tomorrows.jpg'), sampleExcerpt: 'The monsoon rain drummed against the shophouse shutters.' },
  { id: 4, title: 'Letters Never Sent', author: 'Hana Sofea', category: 'Epistolary', description: 'Unsent postcards found in an antique desk spark a journey.', progress: 15, chapters: 24, rating: '4.6', color: '#d97706', coverImage: require('../assets/covers/letters-never-sent.jpg'), sampleExcerpt: 'Dear stranger, if you are reading this, the train to Ipoh has left.' },
  { id: 5, title: 'The Last Summer', author: 'Daniel Brooks', category: 'Coming of Age', description: 'Four friends spend one final summer restoring an old sailboat.', progress: 50, chapters: 36, rating: '4.5', color: '#0284c7', coverImage: require('../assets/covers/the-last-summer.jpg'), sampleExcerpt: 'Salt air and cedar shavings filled the boathouse.' },
  { id: 6, title: 'When We Meet Again', author: 'Nadia Rahman', category: 'Romance', description: 'A pastry chef and architect cross paths every autumn.', progress: 90, chapters: 28, rating: '4.8', color: '#db2777', coverImage: require('../assets/covers/when-we-meet-again.jpg'), sampleExcerpt: 'Steam rose from the cardamom tea as the glasshouse doors opened.' },
  { id: 7, title: 'The Forgotten Garden', author: 'Eleanor Wright', category: 'Historical', description: 'Behind a stone wall lies a conservatory holding a botanist secret.', progress: 10, chapters: 40, rating: '4.7', color: '#16a34a', coverImage: require('../assets/covers/the-forgotten-garden.jpg'), sampleExcerpt: 'Ivy curled around the iron gate beneath decades of moss.' },
  { id: 8, title: 'Whispers of Yesterday', author: 'Farid Iskandar', category: 'Mystery', description: 'A radio host receives late-night calls echoing a 1998 case.', progress: 44, chapters: 34, rating: '4.6', color: '#475569', coverImage: require('../assets/covers/whispers-of-yesterday.jpg'), sampleExcerpt: 'The red ON AIR light hummed softly in the quiet studio.' },
  { id: 9, title: 'Beyond the Horizon', author: 'Sora Takahashi', category: 'Adventure', description: 'A solo navigator charts a course across the archipelago.', progress: 22, chapters: 48, rating: '4.8', color: '#0891b2', coverImage: require('../assets/covers/beyond-the-horizon.jpg'), sampleExcerpt: 'The compass needle steadied at first light.' },
  { id: 10, title: 'A Love Untold', author: 'Amira Yusof', category: 'Drama', description: 'Two musicians communicate through anonymous sheet music.', progress: 60, chapters: 32, rating: '4.7', color: '#9333ea', coverImage: require('../assets/covers/a-love-untold.jpg'), sampleExcerpt: 'A single handwritten measure in pencil waited on the piano stand.' },
];

export const MALAYSIA_HELPLINES = [
  { name: 'Talian Kasih (KPWKM / JKM)', category: 'Abuse & Crisis (24/7)', phone: '15999', note: 'WhatsApp: 019-261 5999' },
  { name: 'Royal Malaysia Police (PDRM)', category: 'Emergency (24/7)', phone: '999', note: 'HQ: +603-2266 2222' },
  { name: "Women's Aid Organisation (WAO)", category: 'Domestic Violence Support', phone: '+603-3000 8858', note: 'TINA 24h WhatsApp: +6018-988 8058' },
  { name: 'Befrienders Malaysia (KL)', category: 'Suicide & Emotional Crisis (24/7)', phone: '+603-7627 2929', note: 'Free & confidential' },
  { name: 'MOH HEAL Line', category: 'Mental Health Support', phone: '15555', note: '8:00 AM – 12:00 AM daily' },
];

export const DAILY_SUPPORTIVE_MESSAGES: string[] = [
  'You are not alone. There are people who care about you.',
  'You deserve to feel safe, respected, and loved.',
  'Your feelings are valid. Never let anyone make you believe otherwise.',
  'Abuse is never your fault.',
  'You are stronger than you think, even on difficult days.',
  'You deserve relationships built on kindness and respect.',
  'Taking small steps towards safety is still progress.',
  'You have the right to speak up and be heard.',
  'Your past does not define your future.',
  'It is okay to ask for help. You do not have to face everything alone.',
  'You deserve peace, not fear.',
  'Being treated with respect is not too much to ask.',
];
