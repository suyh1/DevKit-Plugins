import type { Opt } from '../../../sdk/tool';
import { Fields } from './fields';
import { Database } from './Database';
export const tools = {
  'sqlite-inspect': {
    directory: { section: 'tables', position: 90, purpose: '浏览本地 SQLite 表' },
    file: {
      accept: '.sqlite,.sqlite3,.db,.db3',
      table: true,
      ResultFields: Fields,
      Workbench: Database,
      onPick: () => ({ sheet: '', offset: '0' }),
      exportSuffix: (o: Opt, names: string[]) => o.sheet || names[0],
    },
  },
};
