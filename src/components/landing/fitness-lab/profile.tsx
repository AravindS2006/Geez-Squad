'use client';
/**
 * The body profile the calculators share: entered once, in metric or imperial. Values are
 * kept as typed (strings) in the chosen units and converted to metric for the maths.
 */
import { useId } from 'react';
import { CM_PER_IN, LB_PER_KG, toCm, toKg, type Sex, type UnitSystem } from '@/lib/fitness-tools';
import l from './fitness-lab.module.css';

export type Profile = {
  units: UnitSystem;
  sex: Sex;
  age: string;
  /** Centimetres (metric) or feet (imperial). */
  height: string;
  /** Inches beyond the feet (imperial only). */
  heightIn: string;
  /** Kilograms or pounds. */
  weight: string;
};

export const defaultProfile: Profile = {
  units: 'metric',
  sex: 'female',
  age: '30',
  height: '165',
  heightIn: '',
  weight: '65',
};

export const num = (value: string) => {
  const text = value.trim().replace(',', '.');
  return text ? Number(text) : NaN;
};

/** The profile in metric numbers (NaN where empty). */
export function metricProfile(profile: Profile) {
  const heightCm =
    profile.units === 'metric'
      ? num(profile.height)
      : toCm(num(profile.height) * 12 + (num(profile.heightIn) || 0), 'imperial');
  return {
    sex: profile.sex,
    age: num(profile.age),
    heightCm,
    weightKg: toKg(num(profile.weight), profile.units),
  };
}

/** Converts what is typed when the visitor switches units, so nothing has to be re-entered. */
export function switchUnits(profile: Profile, units: UnitSystem): Profile {
  if (units === profile.units) return profile;
  const { heightCm, weightKg } = metricProfile(profile);
  const fmt = (value: number, places = 0) =>
    Number.isFinite(value) ? String(Math.round(value * 10 ** places) / 10 ** places) : '';
  if (units === 'imperial') {
    const inches = heightCm / CM_PER_IN;
    return {
      ...profile,
      units,
      height: fmt(Math.floor(inches / 12)),
      heightIn: fmt(inches % 12),
      weight: fmt(weightKg * LB_PER_KG),
    };
  }
  return { ...profile, units, height: fmt(heightCm), heightIn: '', weight: fmt(weightKg, 1) };
}

export function NumberField({
  label,
  value,
  onChange,
  unit,
  min,
  max,
  step = 'any',
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number | 'any';
  hint?: string;
}) {
  const id = useId();
  return (
    <label className={l.field} htmlFor={id}>
      <span className={l.fieldLabel}>{label}</span>
      <span className={l.fieldBox}>
        <input
          id={id}
          className={l.input}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {unit && <span className={l.unit}>{unit}</span>}
      </span>
      {hint && <small className={l.fieldHint}>{hint}</small>}
    </label>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className={l.segmented} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Units, sex, age, height and weight: the inputs most calculators need. */
export function ProfileFields({
  profile,
  onProfile,
}: {
  profile: Profile;
  onProfile: (profile: Profile) => void;
}) {
  const set = (key: keyof Profile) => (value: string) => onProfile({ ...profile, [key]: value });
  const imperial = profile.units === 'imperial';
  return (
    <fieldset className={l.profile}>
      <legend>Your details</legend>
      <div className={l.profileRow}>
        <Segmented
          label="Units"
          value={profile.units}
          options={[
            { value: 'metric', label: 'kg · cm' },
            { value: 'imperial', label: 'lb · ft' },
          ]}
          onChange={(units) => onProfile(switchUnits(profile, units))}
        />
        <Segmented
          label="Sex"
          value={profile.sex}
          options={[
            { value: 'female', label: 'Female' },
            { value: 'male', label: 'Male' },
          ]}
          onChange={(sex) => onProfile({ ...profile, sex })}
        />
      </div>
      <div className={l.fields}>
        <NumberField
          label="Age"
          value={profile.age}
          onChange={set('age')}
          unit="yrs"
          min={16}
          max={90}
        />
        {imperial ? (
          <div className={l.pair}>
            <NumberField
              label="Height"
              value={profile.height}
              onChange={set('height')}
              unit="ft"
              min={4}
              max={7}
            />
            <NumberField
              label="Inches"
              value={profile.heightIn}
              onChange={set('heightIn')}
              unit="in"
              min={0}
              max={11.9}
            />
          </div>
        ) : (
          <NumberField
            label="Height"
            value={profile.height}
            onChange={set('height')}
            unit="cm"
            min={120}
            max={230}
          />
        )}
        <NumberField
          label="Weight"
          value={profile.weight}
          onChange={set('weight')}
          unit={imperial ? 'lb' : 'kg'}
          min={imperial ? 66 : 30}
          max={imperial ? 550 : 250}
        />
      </div>
    </fieldset>
  );
}
