import { Fields } from './fields';
import { Parquet } from './Parquet';
export const tools = {
  'parquet-view': {
    directory: { section: 'tables', position: 80, purpose: '按列和行查看 Parquet' },
    file: {
      accept: '.parquet,.pq',
      table: true,
      Fields,
      Workbench: Parquet,
      onPick: () => ({ columns: '', offset: '0' }),
    },
  },
};
