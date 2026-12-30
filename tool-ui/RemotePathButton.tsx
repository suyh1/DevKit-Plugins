import { useState } from 'react';
import { FolderOpen } from 'lucide-react';
import HostPathPicker, { type RemoteDirectory } from 'devkit:v1/HostPathPicker';
import { opsRequest } from 'devkit:v1/operations';
import { remoteAccess } from 'devkit:v1/remote';

// Native dialogs remain on desktop. Portal paths refer to the sharing host.
export function RemotePathButton({ section, kind, purpose, select }: {
  section: string; kind: 'file' | 'directory'; purpose: string; select: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const access = remoteAccess();
  if (!access?.remoteAdmin || !access.services?.[section]?.edit) return null;
  return <>
    <button type="button" className="secondary-button" aria-label={'选择' + purpose}
      title={'浏览共享主机上的' + purpose} onClick={() => setOpen(true)}>
      <FolderOpen size={14} />浏览
    </button>
    {open && <HostPathPicker name="共享主机" kind={kind} purpose={purpose}
      request={directory => opsRequest<RemoteDirectory>(section, 'browse-host-path', { directory, kind })}
      close={() => setOpen(false)} select={path => { setOpen(false); select(path); }} />}
  </>;
}
