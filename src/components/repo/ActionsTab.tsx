import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, ChevronDown, ChevronRight, Circle, Clock, ExternalLink, Play, RefreshCw, XCircle } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { Button, Chip, Empty, ErrorBox, Loading } from '../ui';
import {
  WorkflowRun, cancelWorkflowRun, dispatchWorkflow, listRunArtifacts, listRunJobs, listWorkflowRuns, listWorkflows, rerunWorkflow
} from '../../services/repoService';
import { formatRelativeDate } from '../../services/githubApi';

type Props = { token: string; owner: string; name: string; defaultBranch: string; canWrite: boolean };

const isActive = (run: Pick<WorkflowRun, 'status'>) => run.status === 'in_progress' || run.status === 'queued' || run.status === 'waiting' || run.status === 'pending' || run.status === 'requested';

function StatusIcon({ status, conclusion, size = 18 }: { status: string | null; conclusion: string | null; size?: number }) {
  if (status && status !== 'completed') return status === 'in_progress' ? <RefreshCw color={colors.warning} size={size} /> : <Clock color={colors.muted} size={size} />;
  if (conclusion === 'success') return <CheckCircle2 color={colors.success} size={size} />;
  if (conclusion === 'failure' || conclusion === 'timed_out') return <XCircle color={colors.danger} size={size} />;
  if (conclusion === 'cancelled') return <Ban color={colors.muted} size={size} />;
  return <Circle color={colors.muted} size={size} />;
}

const label = (run: Pick<WorkflowRun, 'status' | 'conclusion'>) => run.status && run.status !== 'completed' ? run.status.replace('_', ' ') : (run.conclusion ?? 'completed').replace('_', ' ');

function duration(start?: string | null, end?: string | null): string {
  if (!start || !end) return '';
  const seconds = Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000));
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}

export function ActionsTab({ token, owner, name, defaultBranch, canWrite }: Props) {
  const queryClient = useQueryClient();
  const [openId, setOpenId] = useState<number | null>(null);
  const [runPanel, setRunPanel] = useState(false);
  const [workflowId, setWorkflowId] = useState<number | null>(null);
  const [ref, setRef] = useState(defaultBranch);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const runs = useQuery({
    queryKey: ['repo-runs', owner, name],
    queryFn: () => listWorkflowRuns(token, owner, name),
    refetchInterval: (query) => (query.state.data?.some(isActive) ? 10000 : false)
  });
  const workflows = useQuery({ queryKey: ['repo-workflows', owner, name], enabled: runPanel, queryFn: () => listWorkflows(token, owner, name) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['repo-runs', owner, name] });

  const dispatch = useMutation({
    mutationFn: async () => {
      if (!workflowId) throw new Error('Choose a workflow.');
      if (!ref.trim()) throw new Error('Enter a branch or tag.');
      await dispatchWorkflow(token, owner, name, workflowId, ref.trim());
    },
    onSuccess: async () => { setNotice('Workflow started. It appears below in a few seconds.'); setError(''); setRunPanel(false); setTimeout(() => void refresh(), 3000); await refresh(); },
    onError: (e) => { setNotice(''); setError(e instanceof Error ? e.message : 'Could not start the workflow. It needs a "workflow_dispatch" trigger.'); }
  });
  const rerun = useMutation({
    mutationFn: ({ id, failedOnly }: { id: number; failedOnly: boolean }) => rerunWorkflow(token, owner, name, id, failedOnly),
    onSuccess: async () => { setNotice('Re-run requested.'); await refresh(); },
    onError: (e) => { setNotice(''); setError(e instanceof Error ? e.message : 'Could not re-run.'); }
  });
  const cancel = useMutation({
    mutationFn: (id: number) => cancelWorkflowRun(token, owner, name, id),
    onSuccess: async () => { setNotice('Cancel requested.'); await refresh(); },
    onError: (e) => { setNotice(''); setError(e instanceof Error ? e.message : 'Could not cancel.'); }
  });

  const askCancel = (id: number) => Alert.alert('Cancel this run?', 'The running workflow will be stopped.', [{ text: 'Keep running', style: 'cancel' }, { text: 'Cancel run', style: 'destructive', onPress: () => { setError(''); cancel.mutate(id); } }]);

  return (
    <View style={styles.wrap}>
      {canWrite ? (
        runPanel ? (
          <View style={styles.card}>
            <Text style={styles.label}>RUN A WORKFLOW</Text>
            {workflows.isPending ? <Loading text="Loading workflows…" /> : null}
            {workflows.isError ? <ErrorBox message={workflows.error.message} onRetry={() => workflows.refetch()} /> : null}
            {workflows.data?.length === 0 ? <Text style={styles.meta}>No active workflows found. Add a file in .github/workflows/ first.</Text> : null}
            <View style={styles.chips}>{workflows.data?.map((w) => <Chip key={w.id} label={w.name} active={w.id === workflowId} onPress={() => setWorkflowId(w.id)} />)}</View>
            <Text style={styles.label}>BRANCH OR TAG</Text>
            <TextInput value={ref} onChangeText={setRef} autoCapitalize="none" autoCorrect={false} style={styles.input} placeholder={defaultBranch} placeholderTextColor={colors.subtle} />
            <Text style={styles.meta}>The workflow must have a “workflow_dispatch” trigger (your APK workflow does).</Text>
            <View style={styles.row}>
              <Button label="Run workflow" icon={<Play color="#11182D" size={14} />} busy={dispatch.isPending} onPress={() => { setError(''); dispatch.mutate(); }} style={{ flex: 1 }} />
              <Button label="Cancel" variant="ghost" onPress={() => setRunPanel(false)} />
            </View>
          </View>
        ) : <Button label="Run a workflow" variant="ghost" icon={<Play color={colors.accent} size={15} />} onPress={() => setRunPanel(true)} />
      ) : null}

      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      {error ? <ErrorBox message={error} /> : null}
      {runs.isPending ? <Loading text="Loading workflow runs…" /> : null}
      {runs.isError ? <ErrorBox message={runs.error.message} onRetry={() => runs.refetch()} /> : null}
      {runs.data?.length === 0 ? <Empty text="No workflow runs yet. Add a workflow under .github/workflows/ and push, or run one manually." /> : null}

      {runs.data?.map((run) => {
        const open = openId === run.id;
        return (
          <View key={run.id} style={styles.card}>
            <Pressable onPress={() => setOpenId(open ? null : run.id)} style={styles.head}>
              <StatusIcon status={run.status} conclusion={run.conclusion} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.title} numberOfLines={2}>{run.display_title}</Text>
                <Text style={styles.meta} numberOfLines={1}>{run.name ?? 'Workflow'} · #{run.run_number} · {run.head_branch ?? '—'} · {run.event}</Text>
                <Text style={styles.meta}>{label(run)}{isActive(run) ? '' : ` · ${duration(run.run_started_at ?? run.created_at, run.updated_at)}`} · {formatRelativeDate(run.created_at)}</Text>
              </View>
              {open ? <ChevronDown color={colors.muted} size={16} /> : <ChevronRight color={colors.muted} size={16} />}
            </Pressable>
            {open ? (
              <RunDetails token={token} owner={owner} name={name} run={run} canWrite={canWrite}
                onRerun={(failedOnly) => { setError(''); rerun.mutate({ id: run.id, failedOnly }); }}
                onCancel={() => askCancel(run.id)} busy={rerun.isPending || cancel.isPending} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function RunDetails({ token, owner, name, run, canWrite, onRerun, onCancel, busy }: { token: string; owner: string; name: string; run: WorkflowRun; canWrite: boolean; onRerun: (failedOnly: boolean) => void; onCancel: () => void; busy: boolean }) {
  const jobs = useQuery({ queryKey: ['repo-run-jobs', owner, name, run.id, run.status], queryFn: () => listRunJobs(token, owner, name, run.id) });
  const artifacts = useQuery({ queryKey: ['repo-run-artifacts', owner, name, run.id], enabled: run.status === 'completed', queryFn: () => listRunArtifacts(token, owner, name, run.id) });
  const failed = run.conclusion === 'failure' || run.conclusion === 'timed_out';

  return (
    <View style={styles.details}>
      {jobs.isPending ? <Loading text="Loading jobs…" /> : null}
      {jobs.isError ? <ErrorBox message={jobs.error.message} onRetry={() => jobs.refetch()} /> : null}
      {jobs.data?.map((job) => (
        <View key={job.id} style={{ gap: 6 }}>
          <View style={styles.jobRow}>
            <StatusIcon status={job.status} conclusion={job.conclusion} size={15} />
            <Text style={styles.jobName}>{job.name}</Text>
            <Text style={styles.meta}>{duration(job.started_at, job.completed_at)}</Text>
          </View>
          {job.steps?.map((step) => (
            <View key={step.number} style={styles.stepRow}>
              <StatusIcon status={step.status} conclusion={step.conclusion} size={12} />
              <Text style={[styles.meta, step.conclusion === 'failure' && { color: colors.danger }]} numberOfLines={1}>{step.name}</Text>
            </View>
          ))}
        </View>
      ))}
      {artifacts.data?.length ? (
        <View style={{ gap: 4 }}>
          <Text style={styles.label}>BUILD ARTIFACTS</Text>
          {artifacts.data.map((a) => <Text key={a.id} style={styles.meta}>📦 {a.name} · {(a.size_in_bytes / 1048576).toFixed(1)} MB{a.expired ? ' · expired' : ''}</Text>)}
          <Text style={styles.meta}>Open the run on GitHub to download artifacts. For one-tap APK downloads, create a release tag (Releases tab).</Text>
        </View>
      ) : null}
      <View style={styles.row}>
        {canWrite && isActive(run) ? <Button label="Cancel run" variant="danger" busy={busy} onPress={onCancel} style={{ flex: 1, minHeight: 38 }} /> : null}
        {canWrite && !isActive(run) ? <Button label="Re-run all" variant="ghost" busy={busy} onPress={() => onRerun(false)} style={{ flex: 1, minHeight: 38 }} /> : null}
        {canWrite && failed ? <Button label="Re-run failed" variant="ghost" busy={busy} onPress={() => onRerun(true)} style={{ flex: 1, minHeight: 38 }} /> : null}
      </View>
      <Button label="Open on GitHub (logs & downloads)" variant="ghost" icon={<ExternalLink color={colors.accent} size={14} />} onPress={() => Linking.openURL(run.html_url)} style={{ minHeight: 38 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  details: { gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  jobRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  jobName: { flex: 1, color: colors.text, fontSize: 11, fontWeight: '800' },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 23 },
  label: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 11, fontWeight: '700', lineHeight: 16 },
  meta: { color: colors.subtle, fontSize: 9, lineHeight: 14 },
  ok: { color: colors.success, fontSize: 10, fontWeight: '700' },
  input: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 }
});
