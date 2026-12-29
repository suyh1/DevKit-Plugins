import {it,expect} from 'vitest';
import {parseHostCsv as parse} from '@host/src/lan-import';
import {createPluginRegistry} from '@host/shared/workspace-plugins.mjs';
import catalog from '../dist/catalog-candidate.json';
const {sessions}=createPluginRegistry(catalog.plugins.filter(p=>p.platforms.includes('all')||p.platforms.includes(process.platform+'-'+process.arch)));
const parseHostCsv=(text:string)=>parse(text,sessions).map(({options,...row})=>({...row,...options}));

  it('imports terminal, FTP and serial connection settings', () => {
    expect(parseHostCsv('mode,address,terminalType,lineEnding\ntelnet,switch,vt100,cr')[0]).toMatchObject({ port: 23, terminalType: 'vt100', lineEnding: 'cr' });
    expect(parseHostCsv('mode,address,ftpSecurity,startDirectory\nftp,nas,implicit,/archive')[0]).toMatchObject({ port: 990, ftpSecurity: 'implicit', startDirectory: '/archive' });
    expect(parseHostCsv('mode,address,baudRate,dataBits,stopBits,parity,flowControl,lineEnding\nserial,COM3,9600,7,2,odd,software,lf')[0]).toMatchObject({
      port: 0, baudRate: 9600, dataBits: 7, stopBits: 2, parity: 'odd', flowControl: 'software', lineEnding: 'lf',
    });
  });

  it('uses each session protocol’s default port in CSV imports', () => {
    const rows = parseHostCsv('mode,address,port\nVNC,screen,\nrdp,desktop,\nsftp,files,2222');
    expect(rows.map(({ mode, port }) => [mode, port])).toEqual([['vnc', 5900], ['rdp', 3389], ['sftp', 2222]]);
  });
