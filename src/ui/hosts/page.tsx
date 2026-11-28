





import { ArrowLeft, Cloud, Cog, Monitor, Plus } from 'lucide-react';
import { useState } from 'react';
import { Sign } from '../logo';
import { t } from '../strings';
import { Badge } from '../components/badge';
import { Button, IconButton } from '../components/button';
import { Spinner } from '../components/spinner';
import { cn } from 'cn';
import { ConnectForm, errorClass } from './connect';
import { EditHost } from './edit';
import { backFromHosts, currentHost, type Host, hostError, hosts, LOCAL, onThisMachine, openHosts, readHosts, useHosts, useHostsFailed, usePairing } from './shell';


export const hostPageClass = 'fixed inset-0 overflow-y-auto bg-background';
export const hostPaneClass = 'frost-pane mx-auto mt-14 mb-12 grid max-w-[720px] gap-5 px-7 pt-6 pb-7';

export function HostsPage() {
  const p = t.hosts.page;
  const all = useHosts();
  const failed = useHostsFailed();
  const pairing = usePairing();
  const [asked] = useState(() => new URLSearchParams(location.search));
  const [adding, setAdding] = useState(asked.has('new'));
  const [editing, setEditing] = useState<string | null>(asked.get('edit'));
  const edited = all?.list.find((d) => d.id === editing);
  const here = onThisMachine(all);
  return (
    <div className={cn(hostPageClass, 'hosts-page')}>
      <div className={hostPaneClass}>
        <header className="flex items-center gap-3.5">
          <Sign size={34} />
          <div className="min-w-0 flex-1">
            <div className="p-kind">{p.kind}</div>
            <h2 className="m-0">{p.title}</h2>
          </div>
          <Button size="small" disabled={pairing} onClick={backFromHosts}>
            <ArrowLeft aria-hidden />
            {p.back}
          </Button>
        </header>
        {!all ? (
          failed ? <Unread /> : <Spinner className="justify-self-center text-muted-foreground" />
        ) : !here ? (
          <Elsewhere all={all} />
        ) : (
          <>
            <p className="m-0 text-sm text-muted-foreground">{p.intro}</p>
            <ul className="m-0 grid list-none gap-2 p-0">
              {all.list.map((d) => (
                <HostRow key={d.id} host={d} shown={d.id === all.current} pairing={pairing} onEdit={() => setEditing(d.id)} />
              ))}
            </ul>
            {adding ? (
              <section className="grid gap-3 rounded-lg border border-border p-4">
                <h3 className="m-0 text-base">{t.hosts.connect.title}</h3>
                <ConnectForm autoFocus onCancel={() => setAdding(false)} />
              </section>
            ) : (
              <div>
                <Button onClick={() => setAdding(true)}>
                  <Plus aria-hidden />
                  {t.hosts.newHost}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      {here && edited && <EditHost key={edited.id} host={edited} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Where a host runs: a monitor for this machine, a cloud for another. */
export function HostIcon({ host, size = 16 }: { host: Pick<Host, 'local'>; size?: number }) {
  const Icon = host.local ? Monitor : Cloud;
  return <Icon size={size} strokeWidth={2} className="flex-none text-muted-foreground" aria-hidden />;
}

function HostRow({ host, shown, pairing, onEdit }: { host: Host; shown: boolean; pairing: boolean; onEdit: () => void }) {
  const p = t.hosts.page;
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState('');
  const open = () => {
    setOpening(true);
    setProblem('');
    
    hosts.open(host.id).then(
      () => setOpening(false),
      (e) => (setOpening(false), setProblem(hostError(e, host.origin ?? ''))),
    );
  };
  return (
    <li className={cn('host-row grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg border border-border px-3.5 py-2.5', shown && 'bg-muted')}>
      <HostIcon host={host} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <b className="[overflow-wrap:anywhere]">{host.name}</b>
          <span className="text-xs text-muted-foreground">{host.local ? t.hosts.thisMachine : t.hosts.remote}</span>
        </div>
        { }
        {host.origin && <div className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{host.origin}</div>}
      </div>
      <div className="flex items-center gap-1.5">
        {shown ? (
          <Badge variant="secondary">{p.shown}</Badge>
        ) : (
          <Button size="small" disabled={opening || pairing} onClick={open}>
            {opening && <Spinner className="size-3.5" />}
            {p.open}
          </Button>
        )}
        <IconButton icon={<Cog />} label={t.hosts.settings} variant="ghost" disabled={pairing} onClick={onEdit} />
      </div>
      {problem && <p role="alert" className={cn(errorClass, 'col-[2/-1]')}>{problem}</p>}
    </li>
  );
}

/** A remote Seismic's page at this address: the list is this machine's to change. */
function Elsewhere({ all }: { all: NonNullable<ReturnType<typeof useHosts>> }) {
  const p = t.hosts.page;
  const [going, setGoing] = useState(false);
  const [problem, setProblem] = useState('');
  const shown = currentHost(all);
  return (
    <div className="grid justify-items-start gap-3">
      <p className="m-0 text-sm text-muted-foreground">{p.elsewhere}</p>
      <Button
        variant="primary"
        disabled={going}
        onClick={() => {
          setGoing(true);
          openHosts(all, shown && shown.id !== LOCAL ? `?edit=${encodeURIComponent(shown.id)}` : '').catch((e) => (setGoing(false), setProblem(hostError(e))));
        }}
      >
        {going && <Spinner className="size-3.5" />}
        {p.openHere}
      </Button>
      {problem && <p role="alert" className={errorClass}>{problem}</p>}
    </div>
  );
}

/** The list could not be read: what the page says, and "Try again". */
export function Unread() {
  return (
    <div className="grid justify-items-start gap-2">
      <p className="m-0 text-sm text-muted-foreground">{t.hosts.unread}</p>
      <Button size="small" onClick={readHosts}>
        {t.hosts.retry}
      </Button>
    </div>
  );
}
