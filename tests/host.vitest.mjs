import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const host=path.resolve(process.env.DEVKIT_HOST_REPO || fileURLToPath(new URL('../../DevKit/',import.meta.url)));
const hostRequire = createRequire(path.join(host,'package.json'));
export default {
  resolve:{alias:{'@host':host,...Object.fromEntries(
    ['react-dom/server','react-dom/client','react-dom','react/jsx-dev-runtime','react/jsx-runtime','react'].map(id=>[id,hostRequire.resolve(id)]))}},
  test:{include:['tests/*-host.test.tsx']},
  server:{fs:{allow:[host,process.cwd()]}},
};
