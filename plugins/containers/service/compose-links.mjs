import path from 'node:path';

// docker ps supplies a comma-separated string, Podman an object. Keep the
// labels inside the service, including on the read-only plugin dependency.
function readFields(labels) {
  if (typeof labels === 'string') {
    const entries = labels.split(/,(?=[\w.-]+=)/).map((pair) => {
      const i = pair.indexOf('=');
      return i > 0 ? [pair.slice(0, i), pair.slice(i + 1)] : [];
    });
    return Object.fromEntries(entries.filter((entry) => entry.length));
  }
  return labels || {};
}

function key(file) {
  const value = path.normalize(file);
  return process.platform === 'win32' ? value.toLowerCase() : value;
}

export function composeSource(labels) {
  const fields = readFields(labels);
  const files = fields['com.docker.compose.project.config_files'];
  const service = fields['com.docker.compose.service'] || fields['io.podman.compose.service'];
  const directory = fields['com.docker.compose.project.working_dir'];
  if (typeof files !== 'string') return;
  const paths = files
    .split(',')
    .map((file) => {
      if (path.isAbsolute(file)) return key(file);
      if (file && typeof directory === 'string' && path.isAbsolute(directory)) return key(path.resolve(directory, file));
    })
    .filter(Boolean);
  if (paths.length) return { paths, service: typeof service === 'string' ? service : '' };
}

// The human-readable registration and the engine's project name are independent.
// Only an exact file match can route a single-container operation.
export async function attachProjects(rows, registrations, resolveFile) {
  const targets = new Map();
  for (const { source } of rows) for (const file of source?.paths ?? []) targets.set(file, new Set());
  if (targets.size) {
    await Promise.all(
      registrations.map(async (project) => {
        try {
          const target = key(await resolveFile(project));
          targets.get(target)?.add(project.id);
        } catch {
          /* One unavailable registration must not hide the remaining containers. */
        }
      }),
    );
  }
  return rows.map(({ container, source }) => {
    const ids = new Set();
    for (const file of source?.paths ?? []) for (const id of targets.get(file)) ids.add(id);
    return ids.size ? { ...container, compose: { ids: [...ids], service: source.service } } : container;
  });
}
