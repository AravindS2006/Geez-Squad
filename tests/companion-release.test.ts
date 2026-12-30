import { it, expect } from 'vitest';
import { publishedAndroid, repository } from '../src/lib/companion-release';
const tag_name = 'android-v1.2.3';
const release = {
  tag_name,
  draft: false,
  prerelease: false,
  assets: [{ name: 'Geez-Squad.apk', size: 1034, state: 'uploaded' }],
};
it('links only to a finished production companion asset in the project repository', () => {
  expect(
    publishedAndroid([
      { ...release, draft: true },
      { ...release, tag_name: '../bad' },
      { ...release, assets: [] },
      { ...release, prerelease: true },
    ]),
  ).toBeNull();
  expect(publishedAndroid([release])?.url).toBe(
    repository + '/releases/download/' + tag_name + '/Geez-Squad.apk',
  );
});
