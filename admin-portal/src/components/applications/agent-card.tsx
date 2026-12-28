'use client';
import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/native-select';
import { toast } from '@/components/ui/use-toast';
import { getAgents, setApplicationAgent } from '@/lib/api';
import { messageOf } from '@/lib/books';
import { usePermissions } from '@/lib/usePermissions';
import type { Application } from '@/types';

/** The B2B agent who sent this customer. Their commission is credited when the visa is delivered and paid. */
export function AgentCard({ application, onDone }: { application: Application; onDone: () => void }) {
  const { can } = usePermissions();
  const [agents, setAgents] = useState<{ _id: string; name: string; commissionPct: number }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { getAgents().then((r) => setAgents(r.data.data.agents)).catch(() => {}); }, []);

  const now = application.agent;
  // An agent's own order earns with the month, not here.
  if (application.user?.corporateType === 'b2b_agent' || (!agents.length && !now)) return null;

  const save = async (agent: string) => {
    setBusy(true);
    try {
      toast({ title: (await setApplicationAgent(application._id, agent)).data.message, variant: 'success' });
      onDone();
    } catch (err) {
      toast({ title: 'Could not save', description: messageOf(err), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardContent className="p-5">
        <label className="block text-sm font-semibold text-foreground" htmlFor="sent-by">Sent by an agent</label>
        <NativeSelect id="sent-by" className="mt-2" value={now?._id || ''} disabled={busy || !can('customers', 'manage')} onChange={(e) => save(e.target.value)}>
          <option value="">No, came directly</option>
          {now && !agents.some((a) => a._id === now._id) && <option value={now._id}>{now.name}</option>}
          {agents.map((a) => <option key={a._id} value={a._id}>{a.name}, {a.commissionPct}%</option>)}
        </NativeSelect>
        {now && <p className="mt-2 text-xs text-muted-foreground">{application.agentPct || 0}% commission, credited when the visa is delivered and everything is paid.</p>}
      </CardContent>
    </Card>
  );
}
