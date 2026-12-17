import { isNewAsset, newestAssets, NEW_ASSET_DAYS } from '@/lib/assets/recency';

const day = Date.UTC(2026, 11, 17);

test('New covers the release day through the next 29 UTC days only', () => {
  const asset = { addedOn: '2026-12-17' };
  const expiry = day + NEW_ASSET_DAYS * 86_400_000;
  expect(isNewAsset(asset, day - 1)).toBe(false);
  expect(isNewAsset(asset, day)).toBe(true);
  expect(isNewAsset(asset, expiry - 1)).toBe(true);
  expect(isNewAsset(asset, expiry)).toBe(false);
});

test.each([undefined, '', '2026-12-18', '2026-02-30', '2026-9-18', 'not a date'])(
  'undated, invalid or future assets never receive a New badge (%s)',
  addedOn => expect(isNewAsset({ addedOn }, day)).toBe(false),
);

test('Newest is cross-category, preserves ties and appends assets with unknown dates', () => {
  const assets = [
    { id: 'future', addedOn: '2026-12-18' },
    { id: 'unknown' },
    { id: 'old', addedOn: '2026-09-10' },
    { id: 'wardrobe', addedOn: '2026-12-17' },
    { id: 'invalid', addedOn: '2026-02-30' },
    { id: 'pantry', addedOn: '2026-12-17' },
  ];
  const ids = (entries: typeof assets) => entries.map(a => a.id);
  expect(ids(newestAssets(assets, day))).toEqual(['wardrobe', 'pantry', 'old', 'future', 'unknown', 'invalid']);
  expect(ids(assets)).toEqual(['future', 'unknown', 'old', 'wardrobe', 'invalid', 'pantry']);
});
