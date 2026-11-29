/**
 * Editable public content for the landing page. The studio owner replaces the SAMPLE
 * entries (coaches, achievers) with real people, photos and links before publishing;
 * entries marked `sample: true` show a small "Sample profile" tag on the page so
 * placeholder people are never presented as real.
 *
 * Coach photos: put square or portrait images in `public/coaches/` and set `photo`
 * (for example `/coaches/coach-one.jpg`). Without a photo the page draws a branded
 * portrait placeholder.
 */
export type CoachProfile = {
  id: string;
  name: string;
  title: string;
  bio: string;
  specialties: string[];
  stats: { label: string; value: string }[];
  photo?: string;
  instagram?: string;
  whatsapp?: string;
  email?: string;
  youtube?: string;
  accent: 'lime' | 'sky' | 'peach' | 'violet';
  sample?: boolean;
};

export type Achiever = {
  name: string;
  title: string;
  highlight: string;
  metric: string;
  sample?: boolean;
};

export type MonthlyChallenge = {
  title: string;
  tagline: string;
  goal: string;
  dailyTarget: string;
  drills: string[];
  kind: 'mobility' | 'strength' | 'conditioning' | 'lifestyle';
};

export type Movement = {
  id: string;
  name: string;
  kind: 'Mobility' | 'Strength' | 'Conditioning';
  figure: 'duckwalk' | 'bearcrawl' | 'squat' | 'crabwalk' | 'lunge' | 'deadlift' | 'pushup';
  benefit: string;
  cues: string[];
};

export const studioInfo = {
  name: 'Geez Squad',
  area: 'Saligramam, Chennai',
  /** Confirm with the studio before publishing. */
  hours: 'Mon – Sat · 6 AM – 11 PM',
  instagram: 'geezsquad2.0',
  /** International format without "+" or spaces, for example 919800000000. Empty hides the link. */
  whatsapp: '',
  mapsQuery: 'Geez Squad Saligramam Chennai',
};

export const coaches: CoachProfile[] = [
  {
    id: 'head-coach',
    name: 'Head Coach',
    title: 'Founder · Mobility & strength',
    bio: 'Built Geez Squad around one idea: move well first, then load it. Duck walks, crawls and deep squats come before the barbell, and every trainee leaves a little more capable than they came in.',
    specialties: ['Mobility flows', 'Strength', 'Fat loss'],
    stats: [
      { label: 'Years coaching', value: '10+' },
      { label: 'Squad members', value: '500+' },
    ],
    instagram: 'geezsquad2.0',
    accent: 'lime',
    sample: true,
  },
  {
    id: 'mobility-coach',
    name: 'Mobility Coach',
    title: 'Animal flow · Joint health',
    bio: 'Turns stiff hips and tight shoulders into smooth, pain-free range. Specialises in ground-based movement, crawling patterns and the famous Geez Squad duck-walk ladder.',
    specialties: ['Animal flow', 'Hip mobility', 'Posture'],
    stats: [
      { label: 'Flows taught', value: '1,200+' },
      { label: 'Avg. session', value: '45 min' },
    ],
    accent: 'sky',
    sample: true,
  },
  {
    id: 'strength-coach',
    name: 'Strength Coach',
    title: 'Strength & conditioning',
    bio: 'Programs progressive strength for real life: squats, hinges, presses and carries, coached one-on-one with form you can trust and progress you can see every week.',
    specialties: ['Progressive overload', 'Functional strength', 'Conditioning'],
    stats: [
      { label: 'PRs this year', value: '300+' },
      { label: 'Max group', value: '5' },
    ],
    accent: 'peach',
    sample: true,
  },
  {
    id: 'nutrition-coach',
    name: 'Nutrition Coach',
    title: 'Food, habits & recovery',
    bio: 'Practical South Indian meal plans that fit your day, not the other way round. Tracks protein, water and sleep alongside your training so results stick.',
    specialties: ['Meal planning', 'Habit coaching', 'Recovery'],
    stats: [
      { label: 'Plans built', value: '400+' },
      { label: 'Check-ins / wk', value: '3' },
    ],
    accent: 'violet',
    sample: true,
  },
];

export const achievers: Achiever[] = [
  {
    name: 'Squad member',
    title: 'Achiever of the month',
    highlight: 'Went from 2 to 10 unbroken duck-walk lengths',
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
    title: 'Duck Walk Ladder',
    tagline: 'The Geez Squad classic.',
    goal: 'Add one length every week',
    dailyTarget: '3 × duck-walk lengths',
    drills: ['Duck walk', 'Deep squat hold', 'Ankle rocks'],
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
    title: 'Animal Flow June',
    tagline: 'Crawl, crab and flow.',
    goal: 'A 2-minute non-stop flow',
    dailyTarget: '4 rounds of 30 seconds',
    drills: ['Bear crawl', 'Crab walk', 'Inchworm'],
    kind: 'mobility',
  },
  {
    title: 'Squat Every Day',
    tagline: 'Sit deep, stand tall.',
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
    drills: ['Duck walk', 'Push-up', 'Glute bridge'],
    kind: 'strength',
  },
  {
    title: 'December Mobility Advent',
    tagline: 'One new drill a day.',
    goal: '31 drills in 31 days',
    dailyTarget: 'Today’s drill × 3 rounds',
    drills: ['Duck walk', 'Bear crawl', 'Cossack squat', 'Inchworm'],
    kind: 'mobility',
  },
];

export const movements: Movement[] = [
  {
    id: 'duck-walk',
    name: 'Duck walk',
    kind: 'Mobility',
    figure: 'duckwalk',
    benefit: 'Ankle, knee and hip mobility with serious leg endurance.',
    cues: ['Sit into a deep squat', 'Chest tall, eyes forward', 'Small, controlled steps'],
  },
  {
    id: 'bear-crawl',
    name: 'Bear crawl',
    kind: 'Mobility',
    figure: 'bearcrawl',
    benefit: 'Shoulder stability, core control and coordination.',
    cues: ['Knees one inch off the floor', 'Opposite hand and foot', 'Back flat as a table'],
  },
  {
    id: 'crab-walk',
    name: 'Crab walk',
    kind: 'Mobility',
    figure: 'crabwalk',
    benefit: 'Opens the chest and shoulders, wakes up the glutes.',
    cues: ['Hips lifted', 'Fingers point to your feet', 'Move opposite limbs'],
  },
  {
    id: 'deep-squat',
    name: 'Deep squat',
    kind: 'Strength',
    figure: 'squat',
    benefit: 'The foundation of everything: legs, hips and posture.',
    cues: ['Feet shoulder-width', 'Knees track over toes', 'Drive up through the whole foot'],
  },
  {
    id: 'reverse-lunge',
    name: 'Reverse lunge',
    kind: 'Strength',
    figure: 'lunge',
    benefit: 'Single-leg strength and balance that carries into daily life.',
    cues: ['Step back long', 'Front knee stays stacked', 'Push the floor away'],
  },
  {
    id: 'deadlift',
    name: 'Hip hinge',
    kind: 'Strength',
    figure: 'deadlift',
    benefit: 'A strong back and glutes, and lifting that protects your spine.',
    cues: ['Soft knees', 'Push hips back', 'Neutral spine all the way'],
  },
  {
    id: 'push-up',
    name: 'Push-up',
    kind: 'Conditioning',
    figure: 'pushup',
    benefit: 'Upper-body strength you can train anywhere.',
    cues: ['Body in one line', 'Elbows at 45°', 'Chest to fist height'],
  },
];
