import { useEffect, useState } from 'react';
import { onAgentSettingsChange } from './api';
import { getHarnessAvailability } from './clients/seismic';
import { AGENT_MODELS, type ModelInfo, type Harness, type HarnessAvailability } from '../core/types';
import { Badge } from './components/badge';
import { Select, SelectItem } from './components/select';
import { t } from './strings';

export function catalogDefault(models?: readonly ModelInfo[] | null) {
  return models?.find((model) => model.isDefault)?.model ?? 'default';
}

export function DefaultEffort({ className, label }: { className?: string; label: string }) {
  return <Select className={className} aria-label={label} value="none" disabled onValueChange={() => {}}>
    <SelectItem value="none">{t.config.agents.noEffort}</SelectItem>
  </Select>;
}

export function modelLabel(model: string, harness: Harness) {
  if (model === 'default') return t.config.agents.modelUnavailable;
  return harness === 'claude' ? t.config.agents.models[model as keyof typeof t.config.agents.models] ?? model : model;
}

function AgentOption({ value, label, isDefault, disabled }: { value: string; label: string; isDefault: boolean; disabled?: boolean }) {
  return <SelectItem value={value} textValue={label} disabled={disabled}>
    <span className="inline-flex max-w-full items-center gap-1.5 align-middle">
      <span className="min-w-0 max-w-full truncate">{label}</span>
      {isDefault && value !== 'default' && <Badge variant="secondary" className="px-1.5 py-0 text-2xs [.cs-choice_[data-slot=select-trigger]_&]:hidden">{t.config.agents.defaultBadge}</Badge>}
    </span>
  </SelectItem>;
}

export function useConnectedHarnesses(on: boolean) {
  const [connected, setConnected] = useState<HarnessAvailability>();
  useEffect(() => {
    setConnected(undefined);
    if (!on) return;
    let revision = 0;
    const refresh = () => {
      const at = ++revision;
      getHarnessAvailability().then(
        (harnesses) => { if (at === revision) setConnected(harnesses); },
        () => { if (at === revision) setConnected(undefined); },
      );
    };
    refresh();
    const stop = onAgentSettingsChange(refresh);
    return () => { ++revision; stop(); };
  }, [on]);
  return connected;
}

export function HarnessOptions({ defaultHarness, connected, portable = true }: { defaultHarness: Harness; connected?: HarnessAvailability; portable?: boolean }) {
  const a = t.config.agents;
  return connected?.configured.map((harness) => {
    const unavailable = !portable && harness !== 'claude';
    const status = unavailable ? a.unavailable : !connected.ready.includes(harness) ? a.harnessDisconnected : '';
    return <AgentOption key={harness} value={harness} label={a.harnesses[harness] + (status ? ` (${status})` : '')} isDefault={harness === defaultHarness} disabled={!!status} />;
  });
}

export function ModelOptions({ harness, models, value, defaultModel }: {
  harness: Harness;
  models?: readonly ModelInfo[] | null;
  value: string;
  defaultModel: string;
}) {
  const offered = harness === 'claude' ? AGENT_MODELS.filter((model) => model !== 'default') : models?.map((model) => model.model) ?? [];
  return [...new Set([...offered, defaultModel, value])].filter((model) => model !== 'default' || model === value).map((model) => {
    const unavailable = models && model !== 'default' && !offered.includes(model);
    const label = modelLabel(model, harness) + (unavailable ? ` (${t.config.agents.unavailable})` : '');
    return <AgentOption key={model} value={model} label={label} isDefault={model === defaultModel} disabled={!!unavailable} />;
  });
}
