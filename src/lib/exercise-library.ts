import { exerciseIds, getExerciseProfile, type ProfileExerciseId } from './exercise-profiles';

export type ArmMode = 'left' | 'right' | 'both' | 'alternating';
export type MeasurementCapability = 'validated' | 'beta' | 'manual' | 'timed';
export type ExerciseDefinition = {
  id: string;
  name: string;
  group: string;
  equipment: string;
  instructions: string[];
  view: string;
  targetUnit: 'reps' | 'seconds';
  capability: MeasurementCapability;
  profileId: ProfileExerciseId | null;
  modes: ArmMode[];
  color: string;
};
const additions = [
  ['laterallunge', 'Lateral lunge', 'Lower body', 'Bodyweight', false],
  ['stepup', 'Step-up', 'Lower body', 'Stable exercise step', false],
  ['calfraise', 'Calf raise', 'Lower body', 'Bodyweight', false],
  ['wallpushup', 'Wall push-up', 'Upper body', 'Wall', false],
  ['floorpress', 'Dumbbell floor press', 'Upper body', 'Dumbbells and mat', false],
  ['birddog', 'Bird dog', 'Core', 'Exercise mat', false],
  ['deadbug', 'Dead bug', 'Core', 'Exercise mat', false],
  ['mountainclimber', 'Mountain climber', 'Conditioning', 'Exercise mat', false],
  ['catcow', 'Cat–cow', 'Mobility', 'Exercise mat', false],
  ['childspose', 'Child’s pose', 'Mobility', 'Exercise mat', true],
  ['hamstringstretch', 'Standing hamstring stretch', 'Mobility', 'Bodyweight', true],
  // Geez Squad mobility signature drills (manual or timed; no camera profile).
  ['duckwalk', 'Duck walk', 'Mobility', 'Bodyweight · open floor', true],
  ['bearcrawl', 'Bear crawl', 'Mobility', 'Bodyweight · open floor', true],
  ['crabwalk', 'Crab walk', 'Mobility', 'Bodyweight · open floor', true],
  ['deepsquathold', 'Deep squat hold', 'Mobility', 'Bodyweight', true],
  ['frogstretch', 'Frog stretch', 'Mobility', 'Exercise mat', true],
  ['worldsgreatest', 'World’s greatest stretch', 'Mobility', 'Exercise mat', false],
  ['hip9090', '90/90 hip switch', 'Mobility', 'Exercise mat', false],
  ['cossacksquat', 'Cossack squat', 'Mobility', 'Bodyweight', false],
  ['inchworm', 'Inchworm', 'Mobility', 'Bodyweight', false],
  ['anklerocks', 'Ankle rocks', 'Mobility', 'Bodyweight', false],
  ['wallslides', 'Wall slides', 'Mobility', 'Wall', false],
  ['thoracicrotation', 'Thoracic rotation', 'Mobility', 'Exercise mat', false],
  ['spidermanlunge', 'Spiderman lunge', 'Mobility', 'Bodyweight', false],
  ['kettlebellswing', 'Kettlebell swing', 'Conditioning', 'Kettlebell', false],
  ['skipping', 'Skipping rope', 'Conditioning', 'Skipping rope', true],
  ['battleropes', 'Battle ropes', 'Conditioning', 'Battle ropes', true],
  ['farmercarry', 'Farmer carry', 'Strength', 'Dumbbells or kettlebells', true],
] as const;
/** Coaching cues for the manual and timed drills; others use the generic manual guide. */
const drillGuides: Partial<Record<string, string[]>> = {
  laterallunge: [
    'Stand tall and take a wide step sideways.',
    'Sit the hips back over the stepping foot while the other leg stays long.',
    'Push through that foot to stand and repeat on the other side.',
  ],
  stepup: [
    'Use a stable low step. Place the whole foot on top.',
    'Rise using the leading leg and stand tall.',
    'Step down under control and alternate sides.',
  ],
  calfraise: [
    'Stand near a support with your feet parallel.',
    'Lift both heels, keeping weight across the balls of your feet.',
    'Pause and lower slowly.',
  ],
  wallpushup: [
    'Place palms on a wall at chest height.',
    'Keep a straight line from head to heels as the elbows bend.',
    'Press back to the start.',
  ],
  floorpress: [
    'Lie on your back with knees bent and light dumbbells above the chest.',
    'Lower until the upper arms gently meet the mat.',
    'Press up with wrists over elbows.',
  ],
  birddog: [
    'Begin on hands and knees with a level back.',
    'Reach one arm and the opposite leg away from each other.',
    'Return slowly and switch sides.',
  ],
  deadbug: [
    'Lie face up with knees above hips and arms reaching up.',
    'Lower one heel and the opposite arm while keeping the torso steady.',
    'Return and switch sides.',
  ],
  mountainclimber: [
    'Start in a high plank with hands beneath shoulders.',
    'Bring one knee toward the chest without lifting the hips.',
    'Step back and alternate sides.',
  ],
  catcow: [
    'Start on hands and knees.',
    'Breathe out and gently round your back.',
    'Breathe in and soften the curve, looking slightly forward.',
  ],
  childspose: [
    'Start kneeling on a mat.',
    'Move hips toward heels only as far as comfortable.',
    'Support the torso on a cushion and breathe slowly.',
  ],
  hamstringstretch: [
    'Place one heel slightly ahead with toes raised.',
    'Bend the supporting knee and hinge gently at the hips.',
    'Hold a mild stretch behind the thigh, then switch sides.',
  ],
  skipping: [
    'Use an open space with enough overhead clearance.',
    'Turn the rope with small wrist circles.',
    'Hop just high enough for the rope and land softly.',
  ],
  battleropes: [
    'Check the anchor with your coach and stand with knees soft.',
    'Alternate small arm movements to create waves.',
    'Keep the trunk steady and rest before grip or form fails.',
  ],
  farmercarry: [
    'Pick up manageable equal loads with a controlled hip hinge.',
    'Stand tall and walk a clear path with short steps.',
    'Stop and lower the loads under control.',
  ],
  duckwalk: [
    'Sit into a deep squat with your heels down if you can.',
    'Keep your chest tall and eyes forward.',
    'Take small, controlled steps. Rise and rest when your knees or hips complain.',
  ],
  bearcrawl: [
    'Hands under shoulders, knees under hips, knees an inch off the floor.',
    'Move the opposite hand and foot together.',
    'Keep your back flat and your hips level.',
  ],
  crabwalk: [
    'Sit, place your hands behind you with fingers toward your feet.',
    'Lift your hips and walk with opposite hand and foot.',
    'Keep your shoulders away from your ears.',
  ],
  deepsquathold: [
    'Feet shoulder-width, toes slightly out.',
    'Sink as low as is comfortable and hold, elbows gently pressing knees out.',
    'Breathe slowly; hold a support if you need balance.',
  ],
  frogstretch: [
    'Knees wide on the mat, ankles in line with knees.',
    'Rock your hips back slowly until you feel the inner thighs.',
    'Hold and breathe. Never force the range.',
  ],
  worldsgreatest: [
    'Step into a long lunge and place both hands inside the front foot.',
    'Rotate and reach the inside arm to the ceiling.',
    'Return and switch sides. One rep per side.',
  ],
  hip9090: [
    'Sit with both knees bent at 90 degrees to one side.',
    'Keep your chest tall and rotate both knees to the other side.',
    'Use your hands for support until you can switch hands-free.',
  ],
  cossacksquat: [
    'Take a wide stance and shift into one bent knee.',
    'Keep the other leg straight with toes up.',
    'Go only as low as feels controlled, then switch sides.',
  ],
  inchworm: [
    'Fold forward and walk your hands out to a plank.',
    'Keep your legs as straight as is comfortable.',
    'Walk your feet back toward your hands and stand up.',
  ],
  anklerocks: [
    'Half-kneel facing a wall.',
    'Drive the front knee toward the wall, heel down.',
    'Rock back and repeat. Count each side.',
  ],
  wallslides: [
    'Back against the wall, arms in a goal-post shape.',
    'Slide your arms up while keeping contact with the wall.',
    'Lower slowly. Stop before your back arches.',
  ],
  thoracicrotation: [
    'Lie on your side with knees bent and arms together.',
    'Open the top arm across your body and follow it with your eyes.',
    'Return slowly. Count each side.',
  ],
  spidermanlunge: [
    'From a plank, step one foot outside the same hand.',
    'Let your hips sink and hold for a breath.',
    'Return and switch sides.',
  ],
  kettlebellswing: [
    'Hinge at the hips with a flat back and soft knees.',
    'Snap the hips forward to float the bell to chest height.',
    'Let it fall back between your legs and hinge again.',
  ],
};
export type AdditionalExerciseId = (typeof additions)[number][0];
export type LibraryExerciseId = ProfileExerciseId | AdditionalExerciseId | `custom:${string}`;
export const armModeLabels: Record<ArmMode, string> = {
  left: 'Left arm',
  right: 'Right arm',
  both: 'Both together',
  alternating: 'Alternating · per arm',
};
export const capabilityLabels: Record<MeasurementCapability, string> = {
  validated: 'Validated automatic',
  beta: 'Automatic beta',
  manual: 'Manual repetitions',
  timed: 'Timed activity',
};
export const exerciseLibrary: ExerciseDefinition[] = [
  ...exerciseIds.map((id): ExerciseDefinition => {
    const p = getExerciseProfile(id);
    return {
      id,
      name: p.name,
      group: p.category,
      equipment:
        p.equipment ??
        (['curl', 'shoulderpress', 'lateralraise', 'row'].includes(id)
          ? 'Optional light dumbbells'
          : 'Bodyweight / exercise mat'),
      instructions: [p.cameraCue, p.startCue, p.moveCue, p.returnCue],
      view: p.cameraCue,
      targetUnit: p.isHold ? 'seconds' : 'reps',
      capability: 'beta',
      profileId: id,
      modes:
        p.limbModes === 'arm'
          ? ['left', 'right', 'both', 'alternating']
          : p.limbModes === 'leg'
            ? ['alternating']
            : [],
      color: p.category === 'Core' ? 'sky' : p.category === 'Lower body' ? 'lime' : 'lavender',
    };
  }),
  ...additions.map(([id, name, group, equipment, timed]): ExerciseDefinition => ({
    id,
    name,
    group,
    equipment,
    targetUnit: timed ? 'seconds' : 'reps',
    capability: timed ? 'timed' : 'manual',
    profileId: null,
    modes: [],
    view: 'Follow your coach’s demonstration. Record your result manually.',
    instructions: drillGuides[id] ?? [
      'Ask your coach to demonstrate the movement and set your comfortable range.',
      'Move under control and stop if you need a break.',
      'Record the repetitions or observed activity time when you finish.',
    ],
    color:
      group === 'Mobility'
        ? 'lime'
        : group === 'Core'
          ? 'sky'
          : group === 'Lower body'
            ? 'lime'
            : 'peach',
  })),
];
export const libraryExerciseIds = exerciseLibrary.map((e) => e.id) as [
  LibraryExerciseId,
  ...LibraryExerciseId[],
];
export const isAutomaticExercise = (id: string): id is ProfileExerciseId =>
  exerciseIds.includes(id as ProfileExerciseId);
export function exerciseDefinition(
  id: string,
  custom: ExerciseDefinition[] = [],
): ExerciseDefinition {
  return (
    exerciseLibrary.find((e) => e.id === id) ??
    custom.find((e) => e.id === id) ?? {
      id,
      name: 'Custom exercise',
      group: 'Coach exercise',
      equipment: 'As instructed',
      instructions: ['Follow your coach’s instructions.'],
      view: 'Manual tracking',
      targetUnit: 'reps',
      capability: 'manual',
      profileId: null,
      modes: [],
      color: 'sky',
    }
  );
}
/** Body part counted by an exercise's left/right modes. */
export function limbNoun(id: string): 'arm' | 'leg' {
  return isAutomaticExercise(id) && getExerciseProfile(id).limbModes === 'leg' ? 'leg' : 'arm';
}
/** Mode label for an exercise; leg exercises say "leg" where curls say "arm". */
export function limbModeLabel(id: string, mode: ArmMode): string {
  return limbNoun(id) === 'leg' ? armModeLabels[mode].replace(/arm/g, 'leg') : armModeLabels[mode];
}
export function usesHoldTime(id: string, custom: ExerciseDefinition[] = []) {
  return exerciseDefinition(id, custom).targetUnit === 'seconds';
}
