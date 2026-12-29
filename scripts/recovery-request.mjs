// A plain workflow_dispatch is verification only. Neither input is inferred
// from the latest branch or release, which may already have moved on.
export function recoveryRequest(env, repository) {
  const { RECOVER_RUN_ID:run, RECOVER_SEQUENCE:sequence, RESTART_UNSIGNED:restart } = env;
  if (!run && !sequence && restart !== 'true') return null;
  const positive = value => /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REPOSITORY !== repository ||
      env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA) || !positive(run) || !positive(sequence) ||
      ![undefined,'','false','true'].includes(restart))
    throw Error('Recovery requires the original run ID and catalog sequence on the official main branch');
  return {run,sequence:Number(sequence), restart:restart === 'true'};
}
