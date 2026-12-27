import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { composeSource, attachProjects } from '../plugins/containers/service/compose-links.mjs';

const directory = path.resolve('fixtures', 'project with space');
const current = path.join(directory, 'compose.yaml');
const other = path.join(directory, 'other.yaml');
const container = { id: 'abc', name: 'orders-1' };
test('Docker and Podman identify the real Compose file without exposing unrelated labels', async () => {
  const docker =
    'app.name=orders,com.docker.compose.project.config_files=' + current + ',dummy=private,com.docker.compose.service=web';
  const podman = {
    'com.docker.compose.project.working_dir': directory,
    'com.docker.compose.project.config_files': 'compose.yaml',
    'io.podman.compose.service': 'web',
  };
  const rows = [docker, podman].map((raw) => ({ container, source: composeSource(raw) }));
  assert.deepEqual(rows[0], rows[1]);
  const registrations = [
    { id: 'original', file: current },
    { id: 'second', file: other },
    { id: 'relocated', file: null },
  ];
  const match = { ...container, compose: { ids: ['original'], service: 'web' } };
  assert.deepEqual(await attachProjects(rows, registrations, async (row) => row.file), [match, match]);
});

test('registrations do not inherit a common name, prefix or an unqualified config file', async () => {
  const rows = [
    null,
    'com.docker.compose.project=orders',
    'com.docker.compose.project.config_files=compose.yaml',
    'com.docker.compose.project.config_files=' + current + '.old',
  ].map((labels) => ({ container, source: composeSource(labels) }));
  assert.deepEqual(
    await attachProjects(rows, [{ id: 'orders' }], () => current),
    rows.map(() => container),
  );
});

test('multiple config files share only their own container, once per registration', async () => {
  const source = composeSource({ 'com.docker.compose.project.config_files': [current, other, current].join(',') });
  const result = await attachProjects(
    [{ container, source }],
    [
      { id: 1, file: current },
      { id: 2, file: other },
    ],
    (p) => p.file,
  );
  assert.deepEqual(result[0].compose.ids, [1, 2]);
});
