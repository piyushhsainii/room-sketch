import { catalogGapRows } from '../catalog-gaps';

test('catalog demand stores registry candidates and hashes private unknown wording', () => {
  const rows = catalogGapRows('test-secret', { projectId: 'private-project', revision: 'rev', archetype: 'general', client: 'bearer',
    requirements: [
      { item: 'private name and email', status: 'needs_custom', detail: 'private prose' },
      { item: 'settee', status: 'approximated', detail: 'private prose', catalog_ids: ['sofa'] },
      { item: 'chair', status: 'placed', detail: 'placed' },
    ] });
  expect(rows).toHaveLength(2);
  expect(JSON.stringify(rows)).not.toMatch(/private|email|settee/);
  expect(rows[1].requirement_key).toBe('sofa');
  expect(rows[0].project_fingerprint).toHaveLength(64);
});
