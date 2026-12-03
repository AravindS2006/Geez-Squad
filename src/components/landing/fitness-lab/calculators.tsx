'use client';
/**
 * Seven calculators sharing one profile: calories and macros, BMI (with the Asian cut-offs
 * Indian guidelines use), body fat (US Navy), ideal weight and waist-to-height, heart-rate
 * zones, one-rep max, and daily water. Each result explains itself and offers to book with
 * the details already filled in.
 */
import { useState } from 'react';
import {
  ArrowUpRight,
  Droplets,
  Dumbbell,
  Flame,
  HeartPulse,
  Ruler,
  Scale,
  Target,
} from 'lucide-react';
import { ACTIVITY_FACTORS, GOAL_ADJUST } from '@/lib/calorie-math';
import {
  bmi,
  bodyFatNavy,
  energyPlan,
  fromKg,
  heartRateZones,
  idealWeight,
  oneRepMax,
  toCm,
  waistToHeight,
  waterIntake,
  type ActivityLevel,
  type CalorieGoal,
} from '@/lib/fitness-tools';
import { AssistantButton } from '@/components/assistant/assistant';
import { metricProfile, num, NumberField, ProfileFields, Segmented, type Profile } from './profile';
import s from '../landing.module.css';
import l from './fitness-lab.module.css';

const TOOLS = [
  { id: 'calories', label: 'Calories & macros', Icon: Flame },
  { id: 'bmi', label: 'BMI', Icon: Scale },
  { id: 'bodyfat', label: 'Body fat', Icon: Ruler },
  { id: 'ideal', label: 'Ideal weight', Icon: Target },
  { id: 'heart', label: 'Heart-rate zones', Icon: HeartPulse },
  { id: 'strength', label: 'One-rep max', Icon: Dumbbell },
  { id: 'water', label: 'Water', Icon: Droplets },
] as const;
type Tool = (typeof TOOLS)[number]['id'];

const Prompt = ({ text = 'Fill in your details to see your result.' }: { text?: string }) => (
  <p className={l.prompt}>{text}</p>
);

function Book({ profile, program }: { profile: Profile; program?: string }) {
  const metric = metricProfile(profile);
  return (
    <AssistantButton
      className={s.ctaLime}
      preset={{
        intent: 'demo',
        ...(program ? { program } : {}),
        ...(Number.isFinite(metric.heightCm)
          ? { heightCm: String(Math.round(metric.heightCm)) }
          : {}),
        ...(Number.isFinite(metric.weightKg)
          ? { weightKg: String(Math.round(metric.weightKg * 10) / 10) }
          : {}),
      }}
    >
      Turn this into a plan <ArrowUpRight size={16} aria-hidden="true" />
    </AssistantButton>
  );
}

function Stat({
  value,
  unit,
  label,
  big = false,
}: {
  value: string | number;
  unit?: string;
  label: string;
  big?: boolean;
}) {
  return (
    <div className={big ? l.statBig : l.stat}>
      <b>
        {value}
        {unit && <small>{unit}</small>}
      </b>
      <span>{label}</span>
    </div>
  );
}

function CaloriesTool({ profile }: { profile: Profile }) {
  const [activity, setActivity] = useState<ActivityLevel>('moderate');
  const [goal, setGoal] = useState<CalorieGoal>('lose');
  const metric = metricProfile(profile);
  const plan = energyPlan({ ...metric, activity, goal });
  return (
    <>
      <div className={l.toolInputs}>
        <label className={l.field}>
          <span className={l.fieldLabel}>Activity</span>
          <select
            className={l.select}
            value={activity}
            onChange={(event) => setActivity(event.target.value as ActivityLevel)}
          >
            {Object.entries(ACTIVITY_FACTORS).map(([id, item]) => (
              <option key={id} value={id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <Segmented
          label="Goal"
          value={goal}
          options={(Object.keys(GOAL_ADJUST) as CalorieGoal[]).map((id) => ({
            value: id,
            label: id === 'lose' ? 'Lose fat' : id === 'gain' ? 'Build muscle' : 'Maintain',
          }))}
          onChange={setGoal}
        />
      </div>
      {plan ? (
        <div className={l.output} aria-live="polite">
          <div className={l.statRow}>
            <Stat
              big
              value={plan.target.toLocaleString('en-IN')}
              unit="kcal"
              label="Daily target"
            />
            <Stat
              value={plan.maintenance.toLocaleString('en-IN')}
              unit="kcal"
              label="Maintenance"
            />
            <Stat value={plan.bmr.toLocaleString('en-IN')} unit="kcal" label="At rest (BMR)" />
          </div>
          <div
            className={l.macroBar}
            role="img"
            aria-label={`Protein ${plan.macros.proteinG} grams, carbs ${plan.macros.carbsG} grams, fat ${plan.macros.fatG} grams`}
          >
            <span data-macro="protein" style={{ flexGrow: plan.split.protein }} />
            <span data-macro="carbs" style={{ flexGrow: plan.split.carbs }} />
            <span data-macro="fat" style={{ flexGrow: plan.split.fat }} />
          </div>
          <ul className={l.macroLegend}>
            <li data-macro="protein">
              <b>{plan.macros.proteinG} g</b> protein
            </li>
            <li data-macro="carbs">
              <b>{plan.macros.carbsG} g</b> carbs
            </li>
            <li data-macro="fat">
              <b>{plan.macros.fatG} g</b> fat
            </li>
          </ul>
          <p className={l.explain}>
            {plan.weeklyKg < 0
              ? `About ${Math.abs(plan.weeklyKg)} kg a week down, a pace you can keep while training hard.`
              : plan.weeklyKg > 0
                ? `About ${plan.weeklyKg} kg a week up: lean gain with strength work.`
                : 'Holding steady while you train.'}{' '}
            In idlis, that’s roughly {Math.round(plan.target / 58)} a day, but we’d rather you ate
            real meals.
          </p>
          <Book
            profile={profile}
            program={goal === 'gain' ? 'Strength & power' : 'Transformation'}
          />
        </div>
      ) : (
        <Prompt />
      )}
    </>
  );
}

function BmiTool({ profile }: { profile: Profile }) {
  const [asian, setAsian] = useState(true);
  const metric = metricProfile(profile);
  const result = bmi(metric.heightCm, metric.weightKg, asian);
  const unit = profile.units === 'metric' ? 'kg' : 'lb';
  const show = (kg: number) => Math.round(fromKg(kg, profile.units));
  return (
    <>
      <div className={l.toolInputs}>
        <Segmented
          label="Cut-offs"
          value={asian ? 'asian' : 'who'}
          options={[
            { value: 'asian', label: 'South Asian (India)' },
            { value: 'who', label: 'WHO global' },
          ]}
          onChange={(value) => setAsian(value === 'asian')}
        />
      </div>
      {result ? (
        <div className={l.output} aria-live="polite">
          <div className={l.statRow}>
            <Stat big value={result.value} label={result.label} />
            <Stat
              value={`${show(result.healthyMinKg)}–${show(result.healthyMaxKg)}`}
              unit={unit}
              label="Healthy range for your height"
            />
          </div>
          <div className={l.gauge} aria-hidden="true">
            <span className={l.gaugeTrack}>
              <i style={{ flexGrow: 3.5 }} data-band="under" />
              <i style={{ flexGrow: asian ? 4.5 : 6.5 }} data-band="healthy" />
              <i style={{ flexGrow: asian ? 2 : 5 }} data-band="over" />
              <i style={{ flexGrow: asian ? 15 : 10 }} data-band="obese" />
            </span>
            <span
              className={l.gaugeNeedle}
              style={{ '--p': result.position } as React.CSSProperties}
            />
          </div>
          <p className={l.explain}>
            BMI ignores muscle: a strong, lean member can read “over”. Pair it with body fat and
            waist-to-height for the real picture.
          </p>
          <Book profile={profile} />
        </div>
      ) : (
        <Prompt />
      )}
    </>
  );
}

function BodyFatTool({ profile }: { profile: Profile }) {
  const [neck, setNeck] = useState('');
  const [waist, setWaist] = useState('');
  const [hip, setHip] = useState('');
  const metric = metricProfile(profile);
  const unit = profile.units === 'metric' ? 'cm' : 'in';
  const result = bodyFatNavy({
    sex: metric.sex,
    heightCm: metric.heightCm,
    neckCm: toCm(num(neck), profile.units),
    waistCm: toCm(num(waist), profile.units),
    hipCm: toCm(num(hip), profile.units),
  });
  const fatKg = result ? (metric.weightKg * result.percent) / 100 : 0;
  return (
    <>
      <div className={l.fields}>
        <NumberField
          label="Neck"
          value={neck}
          onChange={setNeck}
          unit={unit}
          hint="Below the Adam’s apple"
        />
        <NumberField
          label="Waist"
          value={waist}
          onChange={setWaist}
          unit={unit}
          hint={metric.sex === 'male' ? 'At the navel' : 'At the narrowest point'}
        />
        {metric.sex === 'female' && (
          <NumberField
            label="Hips"
            value={hip}
            onChange={setHip}
            unit={unit}
            hint="At the widest point"
          />
        )}
      </div>
      {result ? (
        <div className={l.output} aria-live="polite">
          <div className={l.statRow}>
            <Stat big value={result.percent} unit="%" label={result.band} />
            {Number.isFinite(fatKg) && fatKg > 0 && (
              <>
                <Stat
                  value={Math.round(fromKg(fatKg, profile.units))}
                  unit={profile.units === 'metric' ? 'kg' : 'lb'}
                  label="Fat mass"
                />
                <Stat
                  value={Math.round(fromKg(metric.weightKg - fatKg, profile.units))}
                  unit={profile.units === 'metric' ? 'kg' : 'lb'}
                  label="Lean mass"
                />
              </>
            )}
          </div>
          <p className={l.explain}>
            US Navy tape method: within about 3–4% of a lab scan for most people. Measure relaxed,
            first thing in the morning.
          </p>
          <Book profile={profile} program="Transformation" />
        </div>
      ) : (
        <Prompt text="Measure your neck and waist (and hips for women) with a soft tape." />
      )}
    </>
  );
}

function IdealTool({ profile }: { profile: Profile }) {
  const [waist, setWaist] = useState('');
  const metric = metricProfile(profile);
  const ideal = idealWeight(metric.sex, metric.heightCm);
  const ratio = waistToHeight(toCm(num(waist), profile.units), metric.heightCm);
  const unit = profile.units === 'metric' ? 'kg' : 'lb';
  const show = (kg: number) => Math.round(fromKg(kg, profile.units));
  return (
    <>
      <div className={l.fields}>
        <NumberField
          label="Waist (optional)"
          value={waist}
          onChange={setWaist}
          unit={profile.units === 'metric' ? 'cm' : 'in'}
          hint="For waist-to-height"
        />
      </div>
      {ideal ? (
        <div className={l.output} aria-live="polite">
          <div className={l.statRow}>
            <Stat big value={show(ideal.average)} unit={unit} label="Average of three formulas" />
            <Stat value={show(ideal.devine)} unit={unit} label="Devine" />
            <Stat value={show(ideal.robinson)} unit={unit} label="Robinson" />
            <Stat value={show(ideal.miller)} unit={unit} label="Miller" />
          </div>
          {ratio && (
            <div className={l.statRow}>
              <Stat value={ratio.ratio} label={`Waist-to-height · ${ratio.band}`} />
              <Stat
                value={Math.round(
                  profile.units === 'metric' ? ratio.targetWaistCm : ratio.targetWaistCm / 2.54,
                )}
                unit={profile.units === 'metric' ? 'cm' : 'in'}
                label="Keep your waist under"
              />
            </div>
          )}
          <p className={l.explain}>
            Formulas from height alone. Muscle changes the picture; your coach sets targets from
            body composition, not a single number.
          </p>
          <Book profile={profile} />
        </div>
      ) : (
        <Prompt />
      )}
    </>
  );
}

function HeartTool({ profile }: { profile: Profile }) {
  const [resting, setResting] = useState('');
  const metric = metricProfile(profile);
  const zones = heartRateZones(metric.age, resting ? num(resting) : undefined);
  return (
    <>
      <div className={l.fields}>
        <NumberField
          label="Resting heart rate (optional)"
          value={resting}
          onChange={setResting}
          unit="bpm"
          hint="Count for 60 s on waking"
        />
      </div>
      {zones ? (
        <div className={l.output} aria-live="polite">
          <div className={l.statRow}>
            <Stat big value={zones.max} unit="bpm" label="Estimated max (Tanaka)" />
          </div>
          <ol className={l.zones}>
            {zones.zones.map((zone) => (
              <li key={zone.id} data-zone={zone.id}>
                <span className={l.zoneBar} style={{ '--w': zone.high } as React.CSSProperties} />
                <strong>
                  Zone {zone.id} · {zone.name}
                </strong>
                <b>
                  {zone.from}–{zone.to} bpm
                </b>
                <small>{zone.feel}</small>
              </li>
            ))}
          </ol>
          <p className={l.explain}>
            {zones.method === 'karvonen'
              ? 'Using your resting rate (Karvonen method) for zones that fit your fitness.'
              : 'Add your resting heart rate for more personal zones.'}
          </p>
          <Book profile={profile} program="HIIT & cardio" />
        </div>
      ) : (
        <Prompt text="Enter your age above." />
      )}
    </>
  );
}

function StrengthTool({ profile }: { profile: Profile }) {
  const [weight, setWeight] = useState('60');
  const [reps, setReps] = useState('5');
  const unit = profile.units === 'metric' ? 'kg' : 'lb';
  const result = oneRepMax(num(weight), Math.round(num(reps)));
  return (
    <>
      <div className={l.fields}>
        <NumberField
          label="Weight lifted"
          value={weight}
          onChange={setWeight}
          unit={unit}
          min={1}
        />
        <NumberField
          label="Reps done"
          value={reps}
          onChange={setReps}
          unit="reps"
          min={1}
          max={12}
          step={1}
          hint="1–12 clean reps"
        />
      </div>
      {result ? (
        <div className={l.output} aria-live="polite">
          <div className={l.statRow}>
            <Stat big value={result.max} unit={unit} label="Estimated one-rep max" />
            {profile.units === 'metric' && Number.isFinite(metricProfile(profile).weightKg) && (
              <Stat
                value={(result.max / metricProfile(profile).weightKg).toFixed(2)}
                unit="×"
                label="Bodyweight"
              />
            )}
          </div>
          <table className={l.table}>
            <thead>
              <tr>
                <th scope="col">% of max</th>
                <th scope="col">Load</th>
                <th scope="col">Reps</th>
              </tr>
            </thead>
            <tbody>
              {result.table.map((row) => (
                <tr key={row.percent}>
                  <td>{row.percent}%</td>
                  <td>
                    {row.load} {unit}
                  </td>
                  <td>~{row.reps}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={l.explain}>
            Average of the Epley and Brzycki formulas. Never test a true max without a coach and a
            spotter.
          </p>
          <Book profile={profile} program="Strength & power" />
        </div>
      ) : (
        <Prompt text="Enter a weight and 1–12 reps." />
      )}
    </>
  );
}

function WaterTool({ profile }: { profile: Profile }) {
  const [minutes, setMinutes] = useState('45');
  const [hot, setHot] = useState(true);
  const metric = metricProfile(profile);
  const result = waterIntake(metric.weightKg, num(minutes) || 0, hot);
  return (
    <>
      <div className={l.toolInputs}>
        <NumberField
          label="Training today"
          value={minutes}
          onChange={setMinutes}
          unit="min"
          min={0}
          max={240}
        />
        <Segmented
          label="Weather"
          value={hot ? 'hot' : 'mild'}
          options={[
            { value: 'hot', label: 'Hot & humid' },
            { value: 'mild', label: 'Mild' },
          ]}
          onChange={(value) => setHot(value === 'hot')}
        />
      </div>
      {result ? (
        <div className={l.output} aria-live="polite">
          <div className={l.statRow}>
            <Stat
              big
              value={
                profile.units === 'metric' ? result.litres : Math.round(result.litres * 33.814)
              }
              unit={profile.units === 'metric' ? 'L' : 'fl oz'}
              label="Water a day"
            />
            <Stat value={result.glasses} label="Glasses (250 ml)" />
          </div>
          <div className={l.glasses} aria-hidden="true">
            {Array.from({ length: Math.min(20, result.glasses) }, (_, index) => (
              <span key={index} style={{ '--i': index } as React.CSSProperties} />
            ))}
          </div>
          <p className={l.explain}>
            Spread it through the day and add a pinch of salt or a tender coconut after long sweaty
            sessions.
          </p>
          <Book profile={profile} />
        </div>
      ) : (
        <Prompt />
      )}
    </>
  );
}

export function Calculators({
  profile,
  onProfile,
}: {
  profile: Profile;
  onProfile: (profile: Profile) => void;
}) {
  const [tool, setTool] = useState<Tool>('calories');
  const current = TOOLS.find((item) => item.id === tool)!;
  return (
    <div className={l.calculators}>
      <div className={l.toolList} role="group" aria-label="Choose a calculator">
        {TOOLS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={l.toolChip}
            aria-pressed={tool === id}
            onClick={() => setTool(id)}
          >
            <Icon size={17} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div className={l.calcBody}>
        <ProfileFields profile={profile} onProfile={onProfile} />
        <section className={l.tool} aria-label={current.label}>
          <h3 className={l.toolTitle}>
            <current.Icon size={22} aria-hidden="true" /> {current.label}
          </h3>
          {tool === 'calories' && <CaloriesTool profile={profile} />}
          {tool === 'bmi' && <BmiTool profile={profile} />}
          {tool === 'bodyfat' && <BodyFatTool profile={profile} />}
          {tool === 'ideal' && <IdealTool profile={profile} />}
          {tool === 'heart' && <HeartTool profile={profile} />}
          {tool === 'strength' && <StrengthTool profile={profile} />}
          {tool === 'water' && <WaterTool profile={profile} />}
        </section>
      </div>
    </div>
  );
}
