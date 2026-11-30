/**
 * Built-in public content for the landing page. Studio admins override coaches, monthly
 * achievers and monthly challenges from the app (Administration → Showcase); this file is
 * the fallback the page shows for any section the admin has not configured yet.
 *
 * Entries marked `sample: true` are placeholders and show a small "Sample" tag so
 * placeholder people are never presented as real.
 */
import { studioContact } from './contact';

export type CoachFocus =
  'Strength' | 'Mobility' | 'Transformation' | 'Combat & cardio' | 'Nutrition';

export type CoachProfile = {
  id: string;
  name: string;
  title: string;
  bio: string;
  specialties: string[];
  stats: { label: string; value: string }[];
  /** Square or portrait image under public/ or an uploaded showcase image URL. */
  photo?: string;
  instagram?: string;
  focus?: CoachFocus;
  /** Featured coaches lead the showcase (the founder by default). */
  featured?: boolean;
  sample?: boolean;
};

export type Achiever = {
  id?: string;
  name: string;
  title: string;
  highlight: string;
  metric: string;
  photo?: string;
  month?: string;
  sample?: boolean;
};

export type MonthlyChallenge = {
  id?: string;
  title: string;
  tagline: string;
  goal: string;
  dailyTarget: string;
  drills: string[];
  kind: 'mobility' | 'strength' | 'conditioning' | 'lifestyle';
  photo?: string;
  /** YYYY-MM when an admin scheduled it for a specific month. */
  month?: string;
};

export type Movement = {
  id: string;
  name: string;
  kind: 'Mobility' | 'Workout';
  figure:
    | 'squathold'
    | 'wgs'
    | 'hipflexor'
    | 'catcow'
    | 'squat'
    | 'lunge'
    | 'deadlift'
    | 'pushup'
    | 'press';
  benefit: string;
  cues: string[];
};

export type Program = {
  id: string;
  name: string;
  tag: string;
  text: string;
};

export type Plan = {
  id: string;
  badge: string;
  name: string;
  text: string;
  features: string[];
  highlight?: boolean;
};

export const studioInfo = {
  name: 'Geez Squad',
  area: 'Saligramam, Chennai',
  /** Confirm with the studio before publishing. */
  hours: 'Mon – Sat · 6 AM – 11 PM',
  /** Studio opening hours in IST, used by the time zone converter. */
  openHour: 6,
  closeHour: 23,
  instagram: 'geezsquad2.0',
  whatsapp: studioContact.whatsapp,
  phone: studioContact.phone,
  email: studioContact.email,
  mapsQuery: 'Geez Squad Saligramam Chennai',
  /** The studio's Facebook page URL; the Facebook tile shows once this is set. */
  facebook: '' as string,
  yearsOfExcellence: '15+',
};

export type GallerySource = 'studio' | 'instagram' | 'facebook' | 'google' | 'maps';

export type GalleryShot = {
  /** An image under public/ (for example public/images/social/…). */
  src: string;
  alt: string;
  source: GallerySource;
  caption: string;
  /** The post or listing the photo came from, when it should link back. */
  href?: string;
};

/**
 * Photos for the animated "Who we are" gallery. Add the studio's own social media photos here
 * (save them under public/images/social/ as .webp, about 900 px on the long side) with their
 * source, and the gallery rotates through them with a badge for where each came from.
 */
export const studioGallery: GalleryShot[] = [
  {
    src: '/coaches/Jeeva.png',
    alt: 'Jeeva Sundaramoorthy, founder of Geez Squad',
    source: 'studio',
    caption: 'Founder Jeeva on the floor',
  },
  {
    src: '/images/studio-client-win.webp',
    alt: 'A Geez Squad coach celebrating with a client at the studio',
    source: 'studio',
    caption: 'Celebrating a client win',
  },
  {
    src: '/coaches/Peter.PNG',
    alt: 'Peter Pradeep, Geez Squad head coach',
    source: 'studio',
    caption: '10× Mr. Tamil Nadu, head coach',
  },
  {
    src: '/coaches/Madhumitha.PNG',
    alt: 'Madhumitha, Geez Squad aerobic trainer',
    source: 'studio',
    caption: 'Kickboxing & aerobics',
  },
  {
    src: '/coaches/Nandha.PNG',
    alt: 'Nandha, Geez Squad head coach',
    source: 'studio',
    caption: 'Discipline, every session',
  },
  // Founder and coaches with clients, as posted on the studio's Instagram.
  {
    src: '/images/PHOTO-2023-11-14-11-30-29.jpg',
    alt: 'Geez Squad coach with clients at the studio',
    source: 'instagram',
    caption: 'Squad moments',
  },
  {
    src: '/images/PHOTO-2023-11-14-11-31-39.jpg',
    alt: 'Geez Squad coach with clients at the studio',
    source: 'instagram',
    caption: 'On the studio floor',
  },
  {
    src: '/images/PHOTO-2023-11-14-11-36-28.jpg',
    alt: 'Geez Squad coach with clients at the studio',
    source: 'instagram',
    caption: 'Training with the squad',
  },
  {
    src: '/images/PHOTO-2023-11-14-11-37-14.jpg',
    alt: 'Geez Squad coach with clients at the studio',
    source: 'instagram',
    caption: 'Gym-floor selfie',
  },
  {
    src: '/images/PHOTO-2023-11-14-11-48-48.jpg',
    alt: 'Geez Squad coach with clients at the studio',
    source: 'instagram',
    caption: 'Coach and client',
  },
  {
    src: '/images/PHOTO-2023-11-14-12-00-09.jpg',
    alt: 'Geez Squad coach with clients at the studio',
    source: 'instagram',
    caption: 'Celebrating a client win',
  },
  {
    src: '/images/PHOTO-2023-11-14-12-00-10.jpg',
    alt: 'Geez Squad coach with clients at the studio',
    source: 'instagram',
    caption: 'After the session',
  },
];

/** Bio shown until a coach's designation and story are filled in. */
const PROFILE_PENDING = 'Designation and profile coming soon.';

export const coaches: CoachProfile[] = [
  {
    id: 'jeeva',
    name: 'Jeeva Sundaramoorthy',
    title: 'Founder & owner',
    bio: '15+ years coaching elite athletes and celebrities. ACE, FMTC and HFI certified.',
    specialties: ['Celebrity transformation', 'Strength', 'Mobility'],
    stats: [
      { label: 'Years coaching', value: '15+' },
      { label: 'Certified', value: 'ACE · FMTC · HFI' },
    ],
    photo: '/coaches/Jeeva.png',
    instagram: 'geezsquad2.0',
    focus: 'Transformation',
    featured: true,
  },
  {
    id: 'nandha',
    name: 'Nandha',
    title: 'POD in-charge & head coach',
    bio: 'ACE certified personal trainer with 6+ years of experience. A results-driven coach with a passion for developing individuals and teams, focused on discipline, resilience and long-term growth.',
    specialties: ['Personal training', 'Discipline', 'Team coaching'],
    stats: [
      { label: 'Years coaching', value: '6+' },
      { label: 'Certified', value: 'ACE' },
    ],
    photo: '/coaches/Nandha.PNG',
    focus: 'Strength',
  },
  {
    id: 'peter-pradeep',
    name: 'Peter Pradeep',
    title: 'Head coach',
    bio: 'ACE certified personal trainer with 9 years of experience. 10-time Mr. Tamil Nadu, 2× NPC and Sheru Classic champion 2020.',
    specialties: ['Bodybuilding', 'Strength', 'Contest prep'],
    stats: [
      { label: 'Years coaching', value: '9' },
      { label: 'Mr. Tamil Nadu', value: '10×' },
    ],
    photo: '/coaches/Peter.PNG',
    focus: 'Strength',
  },
  {
    id: 'madhumitha',
    name: 'Madhumitha',
    title: 'Aerobic trainer',
    bio: 'Certified by the World Kickboxing Federation, with karate medals from state, South Zone and national championships.',
    specialties: ['Aerobics', 'Kickboxing', 'Karate'],
    stats: [
      { label: 'Kickboxing', value: 'WKF' },
      { label: 'Karate medals', value: 'National' },
    ],
    photo: '/coaches/Madhumitha.PNG',
    focus: 'Combat & cardio',
  },
  // Coaches with their studio portrait; designation, bio and specialties are added later
  // (Administration → Showcase, or here).
  {
    id: 'arun-kumar',
    name: 'Arun Kumar',
    title: 'Geez Squad coach',
    bio: PROFILE_PENDING,
    specialties: [],
    stats: [],
    photo: '/coaches/Arun_kumar.PNG',
  },
  {
    id: 'deepika',
    name: 'Deepika',
    title: 'Geez Squad coach',
    bio: PROFILE_PENDING,
    specialties: [],
    stats: [],
    photo: '/coaches/Deepika.PNG',
  },
  {
    id: 'hari-vignesh',
    name: 'Hari Vignesh',
    title: 'Geez Squad coach',
    bio: PROFILE_PENDING,
    specialties: [],
    stats: [],
    photo: '/coaches/Hari_vignesh.PNG',
  },
  {
    id: 'jayapal',
    name: 'Jayapal',
    title: 'Geez Squad coach',
    bio: PROFILE_PENDING,
    specialties: [],
    stats: [],
    photo: '/coaches/Jayapal.PNG',
  },
  {
    id: 'sankari',
    name: 'Sankari',
    title: 'Geez Squad coach',
    bio: PROFILE_PENDING,
    specialties: [],
    stats: [],
    photo: '/coaches/Sankari.png',
  },
  {
    id: 'vihaan',
    name: 'Vihaan',
    title: 'Geez Squad coach',
    bio: PROFILE_PENDING,
    specialties: [],
    stats: [],
    photo: '/coaches/Vihaan.png',
  },
  {
    id: 'hariharan',
    name: 'Hariharan',
    title: 'Geez Squad coach',
    bio: PROFILE_PENDING,
    specialties: [],
    stats: [],
    photo: '/coaches/hariharan.PNG',
  },
];

/**
 * Mockup profiles for the rest of the team (the studio has 20+ coaches). Each uses the same
 * posed mockup portrait and a placeholder bio, and shows a "Sample" tag until the studio
 * replaces it with the coach's real photo, name and bio (Administration → Showcase, or this
 * list). "Start from current coaches" skips them.
 */
const MOCKUP_ROLES: { title: string; focus: CoachFocus; specialties: string[] }[] = [
  { title: 'Strength coach', focus: 'Strength', specialties: ['Strength', 'Powerlifting'] },
  { title: 'Mobility coach', focus: 'Mobility', specialties: ['Mobility', 'Yoga'] },
  {
    title: 'Transformation coach',
    focus: 'Transformation',
    specialties: ['Fat loss', 'Transformation'],
  },
  {
    title: 'HIIT & conditioning coach',
    focus: 'Combat & cardio',
    specialties: ['HIIT', 'Conditioning'],
  },
  { title: 'Nutrition coach', focus: 'Nutrition', specialties: ['Nutrition', 'Meal plans'] },
  { title: 'Personal trainer', focus: 'Strength', specialties: ['Personal training', 'Strength'] },
];

export const MOCKUP_COACH_PHOTO = '/coaches/mockup-pose.svg';

export const mockupCoaches: CoachProfile[] = Array.from(
  { length: Math.max(0, 20 - coaches.length) },
  (_, index) => {
    const role = MOCKUP_ROLES[index % MOCKUP_ROLES.length];
    const number = String(index + coaches.length + 1).padStart(2, '0');
    return {
      id: `mockup-${number}`,
      name: `Squad coach ${number}`,
      title: role.title,
      bio: `Profile coming soon. A certified Geez Squad ${role.title.toLowerCase()}; photo, name and bio will be added by the studio.`,
      specialties: role.specialties,
      stats: [],
      photo: MOCKUP_COACH_PHOTO,
      focus: role.focus,
      sample: true,
    };
  },
);

/** The full fallback roster: the real coaches first, then the mockups. */
export const allCoaches: CoachProfile[] = [...coaches, ...mockupCoaches];

export const achievers: Achiever[] = [
  {
    name: 'Squad member',
    title: 'Achiever of the month',
    highlight: 'Touched the floor in a deep squat for the first time in ten years',
    metric: '26 sessions',
    sample: true,
  },
  {
    name: 'Squad member',
    title: 'Most consistent',
    highlight: 'Never missed a 6 AM batch all month',
    metric: '24-day streak',
    sample: true,
  },
  {
    name: 'Squad member',
    title: 'Strength breakthrough',
    highlight: 'First full push-ups after six weeks of 1-on-1 coaching',
    metric: '+12 reps',
    sample: true,
  },
];

/** One challenge per calendar month (index 0 = January). */
export const monthlyChallenges: MonthlyChallenge[] = [
  {
    title: 'New Year Reset',
    tagline: 'Build the habit before the goal.',
    goal: 'Train 20 days this month',
    dailyTarget: '20 minutes of movement',
    drills: ['Deep squat hold', 'Cat–cow', 'Brisk walk'],
    kind: 'lifestyle',
  },
  {
    title: 'Deep Squat February',
    tagline: 'Sit deep, stand tall.',
    goal: 'A 2-minute deep squat hold',
    dailyTarget: '3 squat holds + 10-minute hip flow',
    drills: ['Deep squat hold', 'Ankle rocks', 'Goblet squat'],
    kind: 'mobility',
  },
  {
    title: 'Push-up Progression',
    tagline: 'Wall to floor in 31 days.',
    goal: '100 push-ups in one day by month end',
    dailyTarget: '5 sets at your level',
    drills: ['Wall push-up', 'Incline push-up', 'Push-up'],
    kind: 'strength',
  },
  {
    title: 'Hip Freedom',
    tagline: 'Open the hips, free the back.',
    goal: '90/90 switches without hands',
    dailyTarget: '10-minute hip flow',
    drills: ['90/90 hip switch', 'Cossack squat', 'World’s greatest stretch'],
    kind: 'mobility',
  },
  {
    title: 'Summer Hydration',
    tagline: 'Chennai heat needs a plan.',
    goal: '3 litres a day, 25 days',
    dailyTarget: '3 L water + 1 tender coconut',
    drills: ['Morning mobility', 'Easy walk'],
    kind: 'lifestyle',
  },
  {
    title: 'Strong Back June',
    tagline: 'Hinge, pull and stand tall.',
    goal: '12 strength sessions this month',
    dailyTarget: 'Hinge + pull + 5-minute spine flow',
    drills: ['Hip hinge', 'Band row', 'Thoracic rotation'],
    kind: 'strength',
  },
  {
    title: 'Squat Every Day',
    tagline: 'Legs for life.',
    goal: '1,000 squats this month',
    dailyTarget: '35 quality squats',
    drills: ['Bodyweight squat', 'Goblet squat', 'Deep squat hold'],
    kind: 'strength',
  },
  {
    title: 'Freedom Plank',
    tagline: 'Hold strong for India.',
    goal: 'A 2-minute plank',
    dailyTarget: '3 plank holds',
    drills: ['Plank', 'Side plank', 'Dead bug'],
    kind: 'conditioning',
  },
  {
    title: 'Posture Reset',
    tagline: 'Undo the desk.',
    goal: '30 days of shoulder & spine care',
    dailyTarget: '10-minute posture flow',
    drills: ['Wall slides', 'Thoracic rotation', 'Band row'],
    kind: 'mobility',
  },
  {
    title: 'Step Up October',
    tagline: 'Every step counts.',
    goal: '8,000 steps a day',
    dailyTarget: '8,000 steps + 10 step-ups',
    drills: ['Step-up', 'Calf raise', 'High knees'],
    kind: 'conditioning',
  },
  {
    title: 'Festive Fit',
    tagline: 'Celebrate and keep moving.',
    goal: '12 sessions through the festive month',
    dailyTarget: '25-minute mixed session',
    drills: ['Goblet squat', 'Push-up', 'Glute bridge'],
    kind: 'strength',
  },
  {
    title: 'December Mobility Advent',
    tagline: 'One new drill a day.',
    goal: '31 drills in 31 days',
    dailyTarget: 'Today’s drill × 3 rounds',
    drills: ['World’s greatest stretch', 'Cat–cow', 'Cossack squat', 'Inchworm'],
    kind: 'mobility',
  },
];

/** The Geez method explorer; the first entry is selected by default. */
export const movements: Movement[] = [
  {
    id: 'worlds-greatest',
    name: 'World’s greatest stretch',
    kind: 'Mobility',
    figure: 'wgs',
    benefit: 'Hips, hamstrings and thoracic rotation in a single flowing drill.',
    cues: [
      'Long lunge, hand inside the foot',
      'Rotate and reach to the sky',
      'Eyes follow the hand',
    ],
  },
  {
    id: 'deep-squat-reach',
    name: 'Deep squat reach',
    kind: 'Mobility',
    figure: 'squathold',
    benefit: 'Opens ankles, hips and the upper back in one position you will use every day.',
    cues: ['Heels down, knees wide', 'Chest proud, reach long', 'Breathe into the bottom'],
  },
  {
    id: 'hip-flexor',
    name: 'Hip flexor opener',
    kind: 'Mobility',
    figure: 'hipflexor',
    benefit: 'Undoes hours of sitting and frees the lower back.',
    cues: ['Half-kneel, squeeze the back glute', 'Shift hips forward', 'Reach up and tall'],
  },
  {
    id: 'cat-cow',
    name: 'Cat–cow',
    kind: 'Mobility',
    figure: 'catcow',
    benefit: 'Wakes up the whole spine before any loaded work.',
    cues: ['Hands under shoulders', 'Round, then arch slowly', 'Move one vertebra at a time'],
  },
  {
    id: 'goblet-squat',
    name: 'Goblet squat',
    kind: 'Workout',
    figure: 'squat',
    benefit: 'The foundation of leg strength, coached for depth and control.',
    cues: ['Feet shoulder-width', 'Knees track over toes', 'Drive up through the whole foot'],
  },
  {
    id: 'hip-hinge',
    name: 'Hip hinge',
    kind: 'Workout',
    figure: 'deadlift',
    benefit: 'A strong back and glutes, and lifting that protects your spine.',
    cues: ['Soft knees', 'Push hips back', 'Neutral spine all the way'],
  },
  {
    id: 'reverse-lunge',
    name: 'Reverse lunge',
    kind: 'Workout',
    figure: 'lunge',
    benefit: 'Single-leg strength and balance that carries into daily life.',
    cues: ['Step back long', 'Front knee stays stacked', 'Push the floor away'],
  },
  {
    id: 'push-up',
    name: 'Push-up',
    kind: 'Workout',
    figure: 'pushup',
    benefit: 'Upper-body strength you can train anywhere.',
    cues: ['Body in one line', 'Elbows at 45°', 'Chest to fist height'],
  },
  {
    id: 'overhead-press',
    name: 'Overhead press',
    kind: 'Workout',
    figure: 'press',
    benefit: 'Strong, healthy shoulders built on the mobility you earned first.',
    cues: ['Ribs down, glutes on', 'Press straight up', 'Head through at the top'],
  },
];

/** The studio's programs, as on its earlier site. */
export const programs: Program[] = [
  {
    id: 'strength',
    name: 'Strength & power',
    tag: 'Beginner–advanced',
    text: 'Build raw strength through progressive overload, compound movements and structured periodisation designed by elite coaches.',
  },
  {
    id: 'hiit',
    name: 'HIIT & cardio',
    tag: 'High intensity',
    text: 'Torch fat and lift your cardiovascular performance with metabolic conditioning that pushes your limits every session.',
  },
  {
    id: 'transformation',
    name: 'Transformation',
    tag: 'Body recomp',
    text: 'Comprehensive 12-week programs combining training, nutrition and mindset coaching for total body transformation.',
  },
  {
    id: 'personal',
    name: 'Personal training',
    tag: '1-on-1',
    text: 'Individual attention from a dedicated coach who programs for your goals, lifestyle and recovery, including private celebrity slots.',
  },
  {
    id: 'mobility',
    name: 'Yoga & mobility',
    tag: 'Recovery',
    text: 'Restore, stretch and improve how you move. Essential for performance, injury prevention and mental clarity.',
  },
  {
    id: 'athlete',
    name: 'Athlete training',
    tag: 'Performance',
    text: 'Sport-specific programming for athletes who want an edge in speed, agility, strength and explosive power.',
  },
];

/** Coaching formats, as on the studio's earlier site. Prices are quoted on request. */
export const plans: Plan[] = [
  {
    id: 'online',
    badge: 'Remote',
    name: 'Online coaching',
    text: '100% personalised programming delivered digitally, anywhere in the world.',
    features: [
      'Custom workout plans',
      'Live 1-on-1 video sessions',
      'Nutrition guidance',
      'Form video review',
      'WhatsApp support',
    ],
  },
  {
    id: 'hybrid',
    badge: 'Most popular',
    name: 'Hybrid training',
    text: 'The balance of in-studio coaching and structured independent training.',
    features: [
      '2× in-studio sessions a week',
      'Full studio access',
      'Custom nutrition plan',
      'Goal and attendance tracking',
      'Priority support',
    ],
    highlight: true,
  },
  {
    id: 'transformation',
    badge: 'Elite',
    name: '1-on-1 transformation',
    text: 'The ultimate high-touch coaching experience for rapid, life-changing results.',
    features: [
      'Unlimited personal sessions',
      'Done-for-you meal plans',
      'Recovery & mobility coaching',
      'Daily accountability',
      'Private celebrity slots',
    ],
  },
];
