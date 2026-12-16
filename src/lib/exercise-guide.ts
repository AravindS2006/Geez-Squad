import { exerciseLibrary } from './exercise-library';

const patterns = [
  [
    'squat gobletsquat sumosquat wallsit deepsquathold duckwalk',
    'Quadriceps and glutes',
    'Keep the whole foot grounded. Reduce depth if the heels lift or the knees collapse inward.',
    'Supported squat to a high chair',
  ],
  [
    'lunge reverselunge stepup',
    'Quadriceps, glutes and calves',
    'Keep the front knee tracking over the foot. Avoid pushing off the back foot to rush the ascent.',
    'Supported split squat with a short range',
  ],
  [
    'laterallunge cossacksquat frogstretch',
    'Inner thighs and glutes',
    'Ease into the range gradually. Avoid bouncing or twisting a planted knee.',
    'Supported side-to-side weight shifts',
  ],
  [
    'glutebridge romaniandeadlift kettlebellswing hamstringstretch',
    'Glutes and hamstrings',
    'Move through the hips. Avoid rounding or overextending the lower back.',
    'Unloaded hip hinge toward a wall',
  ],
  [
    'pushup inclinepushup kneepushup wallpushup floorpress',
    'Chest, triceps and front shoulders',
    'Keep the shoulders away from the ears. Avoid flaring the elbows straight out.',
    'Standing wall press with a shorter range',
  ],
  [
    'curl hammercurl',
    'Biceps and forearms',
    'Keep the upper arms steady. Avoid rocking the torso to lift the load.',
    'Seated curl with a lighter load',
  ],
  [
    'shoulderpress lateralraise frontraise wallslides',
    'Deltoids and shoulder blade stabilisers',
    'Keep ribs stacked over the hips. Avoid arching the back or shrugging to gain height.',
    'Unloaded arm raise in a comfortable range',
  ],
  [
    'row bandrow',
    'Upper back, lats and biceps',
    'Draw elbows toward the ribs. Avoid jerking the weight or craning the neck.',
    'Seated shoulder blade squeeze',
  ],
  [
    'tricepsextension',
    'Triceps',
    'Keep elbows steady and avoid forcing the end of the range.',
    'Light band press-down',
  ],
  [
    'plank sideplank crunch deadbug birddog farmercarry',
    'Abdominals, obliques and trunk stabilisers',
    'Keep breathing and stop the set when the trunk sags or twists.',
    'Standing brace with slow breaths',
  ],
  [
    'jumpingjack stepjack highknees skipping mountainclimber',
    'Hip flexors, calves and cardiovascular endurance',
    'Keep an even rhythm and avoid hard, noisy landings.',
    'Marching in place',
  ],
  [
    'calfraise anklerocks',
    'Calves and ankles',
    'Keep the ankle aligned over the foot. Avoid rolling onto the outer toes.',
    'Seated heel raises',
  ],
  [
    'bearcrawl crabwalk inchworm battleropes',
    'Shoulders and trunk stabilisers',
    'Keep the trunk steady and avoid collapsing into the shoulders.',
    'Alternating hand taps against a wall',
  ],
  [
    'hip9090 spidermanlunge worldsgreatest',
    'Hip rotators and hip flexors',
    'Move slowly. Do not force your knees to the ground or push into pinching.',
    'Seated hip rotation in a chair',
  ],
  [
    'thoracicrotation catcow childspose',
    'Upper back and spinal mobility',
    'Move with the breath. Avoid forcing a twist through the lower back.',
    'Small seated upper-back rotations',
  ],
] as const;
export const guide = exerciseLibrary.map((exercise) => {
  const pattern = patterns.find((row) => row[0].split(' ').includes(exercise.id));
  return { ...exercise, muscles: pattern?.[1], caution: pattern?.[2], alternative: pattern?.[3] };
});
