



import { useId, useState } from 'react';
import { t } from '../strings';
import { Button, CloseButton } from '../components/button';
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/dialog';
import { Input } from '../components/input';
import { Spinner } from '../components/spinner';
import { errorClass, fieldClass, fieldLabelClass } from './connect';
import { type Host, hostError, hosts, originOf } from './shell';

export function EditHost({ host, onClose }: { host: Host; onClose: () => void }) {
  const e = t.hosts.edit;
  const id = useId();
  const [name, setName] = useState(host.name);
  const [address, setAddress] = useState(host.origin ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'save' | 'pair' | 'remove' | null>(null);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');
  const [removing, setRemoving] = useState(false);
  const run = async (what: NonNullable<typeof busy>, act: () => Promise<string | void>, about = host.origin ?? '') => {
    setBusy(what);
    setProblem('');
    setDone('');
    try {
      const said = await act();
      if (said) setDone(said);
      setBusy(null);
      return true;
    } catch (err) {
      setProblem(hostError(err, about));
      setBusy(null);
      return false;
    }
  };
  const moved = originOf(address);
  const editAddress = (text: string) => {
    if (originOf(text) !== moved) setCode('');
    setAddress(text);
    setProblem('');
    setDone('');
  };
  const save = () => run('save', async () => (await hosts.rename(host.id, name.trim()), e.saved));
  const pair = () => {
    if (!moved) return setProblem(t.hosts.connect.badAddress);
    if (!/^\d{6}$/.test(code)) return setProblem(t.hosts.connect.badCode);
    void run('pair', async () => {
      const { opened } = await hosts.pair(host.id, code, moved !== host.origin ? moved : undefined);
      setCode('');
      return opened ? undefined : e.paired;
    }, moved);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent glass className="host-edit grid w-[min(520px,100%)] gap-4 overflow-y-auto rounded-2xl px-6 py-6">
        <div className="flex items-start gap-3">
          <DialogTitle className="m-0 min-w-0 flex-1 text-xl font-semibold [overflow-wrap:anywhere]">{e.title(host.name)}</DialogTitle>
          <CloseButton label={e.close} variant="ghost" disabled={!!busy} onClick={onClose} />
        </div>
        {host.local && <DialogDescription className="m-0 text-sm text-muted-foreground">{e.localHint}</DialogDescription>}
        <form
          className="flex items-end gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!busy) void save();
          }}
        >
          <label className={`${fieldClass} flex-1`}>
            <span className={fieldLabelClass}>{e.name}</span>
            <Input placeholder={e.namePlaceholder} value={name} disabled={!!busy} onChange={(ev) => (setName(ev.target.value), setDone(''))} />
          </label>
          <Button type="submit" disabled={!!busy || name.trim() === host.name}>
            {busy === 'save' && <Spinner className="size-3.5" />}
            {e.save}
          </Button>
        </form>
        {host.origin && (
          <form
            className="grid gap-3 border-t border-border pt-4"
            onSubmit={(ev) => {
              ev.preventDefault();
              if (!busy) pair();
            }}
          >
            <label className={fieldClass}>
              <span className={fieldLabelClass}>{e.address}</span>
              <Input spellCheck={false} autoCapitalize="off" value={address} disabled={!!busy} onChange={(ev) => editAddress(ev.target.value)} />
            </label>
            <p className="m-0 text-sm text-muted-foreground">{e.pairHint}</p>
            <div className="flex items-end gap-2">
              <label className={`${fieldClass} w-36`}>
                <span className={fieldLabelClass}>{t.hosts.connect.code}</span>
                <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" className="font-mono tracking-widest" value={code} disabled={!!busy} onChange={(ev) => (setCode(ev.target.value.replace(/\D/g, '')), setProblem(''))} />
              </label>
              <Button type="submit" disabled={!!busy || !code} aria-describedby={problem ? `${id}-problem` : undefined}>
                {busy === 'pair' && <Spinner className="size-3.5" />}
                {busy === 'pair' ? e.pairing : e.pair}
              </Button>
            </div>
          </form>
        )}
        {problem && (
          <p id={`${id}-problem`} role="alert" className={errorClass}>
            {problem}
          </p>
        )}
        {done && !problem && (
          <p role="status" className="m-0 text-sm text-approved-strong">
            {done}
          </p>
        )}
        {!host.local && (
          <div className="flex border-t border-border pt-4">
            <Button variant="danger" disabled={!!busy} onClick={() => setRemoving(true)}>
              {busy === 'remove' && <Spinner className="size-3.5" />}
              {e.remove}
            </Button>
          </div>
        )}
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title={e.removeTitle}
          scrollBody
          confirm={{
            label: e.remove,
            variant: 'destructive',
            onClick: () => void run('remove', () => hosts.remove(host.id)).then((ok) => ok && onClose()),
          }}
          cancel={t.hosts.connect.cancel}
          busy={!!busy}
        >
          <p>{e.removeHint(host.name)}</p>
        </ConfirmDialog>
      </DialogContent>
    </Dialog>
  );
}
