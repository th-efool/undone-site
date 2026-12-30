'use client';

import type { ChatDialog } from '../ui';
import { Viewer } from '../viewer/Viewer';
import { Account } from './Account';
import { Add } from './Add';
import { Delete } from './Delete';
import { Files } from './Files';
import { Forward } from './Forward';
import { Group } from './Group';
import { Join } from './Join';
import { Keys } from './Keys';
import { Later } from './Later';
import { LinkSheet } from './LinkSheet';
import { Mute } from './Mute';
import { NewGroup } from './NewGroup';
import { PlaceSheet } from './PlaceSheet';
import { Poll } from './Poll';
import { Report } from './Report';
import { Requests } from './Requests';
import { Scheduled } from './Scheduled';
import { Block, DeleteGroup, Empty, Leave, Owner, Remove } from './Sure';
import { Reactions, Seen } from './Who';
import { Write } from './Write';

/** Every popup of the messages page, one at a time. */
export function Dialogs({ dialog, onClose }: { dialog: ChatDialog; onClose: () => void }) {
  switch (dialog.kind) {
    case 'write': return <Write onClose={onClose} />;
    case 'account': return <Account userId={dialog.userId} text={dialog.text} onClose={onClose} />;
    case 'new-group': return <NewGroup people={dialog.people} onClose={onClose} />;
    case 'group': return <Group chat={dialog.chat} onClose={onClose} />;
    case 'add': return <Add chat={dialog.chat} people={dialog.people} onClose={onClose} />;
    case 'link': return <LinkSheet chat={dialog.chat} onClose={onClose} />;
    case 'join': return <Join code={dialog.code} onClose={onClose} />;
    case 'mute': return <Mute chat={dialog.chat} onClose={onClose} />;
    case 'place': return <PlaceSheet chat={dialog.chat} onClose={onClose} />;
    case 'empty': return <Empty chat={dialog.chat} onClose={onClose} />;
    case 'leave': return <Leave chat={dialog.chat} onClose={onClose} />;
    case 'delete-group': return <DeleteGroup chat={dialog.chat} onClose={onClose} />;
    case 'block': return <Block chat={dialog.chat} onClose={onClose} />;
    case 'report': return <Report chat={dialog.chat} message={dialog.message} onClose={onClose} />;
    case 'owner': return <Owner chat={dialog.chat} member={dialog.member} onClose={onClose} />;
    case 'remove': return <Remove chat={dialog.chat} member={dialog.member} onClose={onClose} />;
    case 'delete': return <Delete chat={dialog.chat} messages={dialog.messages} onClose={onClose} />;
    case 'forward': return <Forward messages={dialog.messages} onClose={onClose} />;
    case 'seen': return <Seen chat={dialog.chat} message={dialog.message} onClose={onClose} />;
    case 'reactions': return <Reactions message={dialog.message} onClose={onClose} />;
    case 'poll': return <Poll chat={dialog.chat} onClose={onClose} />;
    case 'files': return <Files {...dialog} onClose={onClose} />;
    case 'later': return <Later chat={dialog.chat} text={dialog.text} onClose={onClose} />;
    case 'scheduled': return <Scheduled chat={dialog.chat} onClose={onClose} />;
    case 'viewer': return <Viewer chat={dialog.chat} message={dialog.message} fileId={dialog.fileId} onClose={onClose} />;
    case 'requests': return <Requests onClose={onClose} />;
    case 'keys': return <Keys onClose={onClose} />;
  }
}
