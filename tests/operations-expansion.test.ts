import { expect, it } from 'vitest';
import { adjustment, type TermAdjustment } from '@/lib/studio-operations';
import { waveAudio, encodeVoice, voiceLimit, voiceRate } from '@/lib/voice-note';

const term = {
  id: 'a',
  memberId: 'm',
  offerId: 'monthly',
  planName: 'Monthly',
  startsOn: '2028-02-01',
  endsOn: '2028-02-29',
  status: 'active',
  feePaise: 120000,
};
const premium = {
  id: 'other',
  name: 'Premium',
  durationDays: 60,
  pricePaise: 300000,
  active: true,
  description: '',
};
const run = (change: TermAdjustment['change'], terms = [term]) =>
  adjustment(
    term,
    { id: 'a', action: 'adjustTerm', change, effectiveOn: '2028-02-11', expectedEnd: term.endsOn },
    [
      { id: 'm', status: 'active' },
      { id: 'n', status: 'active' },
    ],
    [premium],
    terms,
    '2028-02-10',
  );

it('moves the remaining days across leap month end without double charging', () => {
  expect(run({ kind: 'freeze', days: 7 })).toMatchObject({
    endsOn: '2028-02-10',
    next: { startsOn: '2028-02-18', endsOn: '2028-03-07', feePaise: 0 },
  });
  expect(run({ kind: 'end' })).toEqual({ endsOn: '2028-02-10', next: null });
  expect(term.feePaise).toBe(120000);
});
it('rejects a freeze that would collide with a renewal', () => {
  expect(() =>
    run({ kind: 'freeze', days: 7 }, [
      term,
      { ...term, id: 'b', startsOn: '2028-03-01', endsOn: '2028-04-01' },
    ]),
  ).toThrow('overlap');
});
it('upgrades only the remaining period and transfers no historical charges', () => {
  expect(run({ kind: 'upgrade', offerId: 'other', feePaise: 1000 }).next).toMatchObject({
    feePaise: 1000,
    planName: 'Premium',
    endsOn: term.endsOn,
  });
  expect(run({ kind: 'transfer', memberId: 'n' }).next).toMatchObject({
    memberId: 'n',
    feePaise: 0,
    endsOn: term.endsOn,
  });
  expect(() => run({ kind: 'transfer', memberId: 'm' })).toThrow('different');
});
it('restricts recordings to mono 16 kHz WAV with a 30 second cap', () => {
  const samples = encodeVoice(new Float32Array(voiceLimit));
  expect(samples.length).toBe(voiceLimit);
  const wav = waveAudio(samples);
  const view = new DataView(wav.buffer);
  expect(view.getUint32(24, true)).toBe(voiceRate);
  expect(view.getUint32(40, true)).toBe(voiceLimit);
  expect(wav.length).toBe(44 + voiceLimit);
});
