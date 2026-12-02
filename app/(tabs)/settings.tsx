import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, Switch, Text, TextInput, View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { clearQueryCache } from '../../src/services/queryPersistence';
import { Download, History, Gauge, Trash2, Github, LockKeyhole, Palette, Info, Bell, ShieldCheck, ChevronRight, LogOut, ExternalLink, CheckCircle2, CircleAlert, X } from 'lucide-react-native';
import { Screen } from '../../src/components/Screen';
import { SectionTitle } from '../../src/components/SectionTitle';
import { colors } from '../../src/theme/colors';
import { GITHUB_CLIENT_ID, GITHUB_DEVICE_VERIFICATION_URL, GITHUB_SCOPES } from '../../src/config/github';
import { getGitHubUser, pollForDeviceAccessToken, requestDeviceAuthorization, type DeviceAuthorization } from '../../src/services/githubAuth';
import { useAuthStore } from '../../src/store/authStore';
import { usePrefsStore } from '../../src/store/prefsStore';
import { getRateLimit } from '../../src/services/repoService';

function SettingRow({ icon, title, detail, last = false }: { icon: React.ReactNode; title: string; detail: string; last?: boolean }) {
  return (
    <>
      <View style={styles.row}>
        <View style={styles.rowIcon}>{icon}</View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.rowTitle}>{title}</Text>
          <Text style={styles.rowDetail}>{detail}</Text>
        </View>
        <ChevronRight color={colors.subtle} size={17} />
      </View>
      {!last ? <View style={styles.divider} /> : null}
    </>
  );
}

export default function Settings() {
  const { user, isConnected, connect, disconnect, sessionNotice, hydrate } = useAuthStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deviceAuth, setDeviceAuth] = useState<DeviceAuthorization | null>(null);
  const [authStatus, setAuthStatus] = useState('');
  const attemptId = useRef(0);
  const { defaultCommitMessage, setDefaultCommitMessage, confirmDestructive, setConfirmDestructive, history, clearHistory, favorites, resetAll, downloadFolder, setDownloadFolder, offlineCache, setOfflineCache } = usePrefsStore();
  const accessToken = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const [rate, setRate] = useState('');

  const checkRate = async () => {
    if (!accessToken) return;
    setRate('Checking…');
    try {
      const r = await getRateLimit(accessToken);
      setRate(`${r.remaining} of ${r.limit} requests left · resets ${new Date(r.reset * 1000).toLocaleTimeString()}`);
    } catch (err) {
      setRate(err instanceof Error ? err.message : 'Could not check the limit.');
    }
  };

  useEffect(() => () => { attemptId.current += 1; }, []);

  const handleConnect = async () => {
    if (!GITHUB_CLIENT_ID) {
      setError('GitHub Client ID is not configured. Add EXPO_PUBLIC_GITHUB_CLIENT_ID to your .env file, then restart Expo.');
      return;
    }

    const thisAttempt = ++attemptId.current;
    setBusy(true);
    setError('');
    setAuthStatus('Requesting a temporary verification code…');
    setDeviceAuth(null);

    try {
      const authorization = await requestDeviceAuthorization(GITHUB_CLIENT_ID, GITHUB_SCOPES);
      if (attemptId.current !== thisAttempt) return;
      setDeviceAuth(authorization);
      setAuthStatus('Enter the code on GitHub. Keep this screen open while we wait.');

      try {
        await Linking.openURL(authorization.verification_uri || GITHUB_DEVICE_VERIFICATION_URL);
      } catch {
        setAuthStatus('Open GitHub using the button below, then enter the code.');
      }

      const accessToken = await pollForDeviceAccessToken(
        GITHUB_CLIENT_ID,
        authorization,
        () => attemptId.current !== thisAttempt,
        setAuthStatus
      );
      if (attemptId.current !== thisAttempt) return;

      setAuthStatus('GitHub approved the request. Loading your profile…');
      const profile = await getGitHubUser(accessToken);
      if (attemptId.current !== thisAttempt) return;
      await connect({ accessToken, user: profile, savedAt: Date.now() });
      setDeviceAuth(null);
      setAuthStatus('');
    } catch (err) {
      if (attemptId.current === thisAttempt) {
        setError(err instanceof Error ? err.message : 'Unable to connect to GitHub.');
        setDeviceAuth(null);
        setAuthStatus('');
      }
    } finally {
      if (attemptId.current === thisAttempt) setBusy(false);
    }
  };

  const handleCancel = () => {
    attemptId.current += 1;
    setBusy(false);
    setDeviceAuth(null);
    setAuthStatus('');
    setError('Sign-in cancelled.');
  };

  const openVerificationPage = async () => {
    try {
      await Linking.openURL(deviceAuth?.verification_uri || GITHUB_DEVICE_VERIFICATION_URL);
    } catch {
      setError('Could not open GitHub. Open https://github.com/login/device in your browser and enter the code shown here.');
    }
  };

  const handleDisconnect = () => {
    Alert.alert('Disconnect GitHub?', 'Your saved GitHub token will be removed from this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: () => { void disconnect().catch((err) => setError(err instanceof Error ? err.message : 'Could not disconnect.')); } }
    ]);
  };

  return (
    <Screen tabScreen>
      <SectionTitle title="Settings" subtitle="Account, security and application preferences." />

      {sessionNotice ? (
        <View style={styles.noticeBox}>
          <CircleAlert color={colors.warning} size={16} />
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={styles.noticeText}>{sessionNotice}</Text>
            {!isConnected ? <Pressable onPress={() => void hydrate()}><Text style={styles.noticeAction}>Try again</Text></Pressable> : null}
          </View>
        </View>
      ) : null}

      <View style={styles.account}>
        {isConnected && user?.avatar_url ? (
          <Image source={{ uri: user.avatar_url }} style={styles.avatar} />
        ) : (
          <View style={styles.accountIcon}><Github color={colors.text} size={25} /></View>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.accountTitle}>{isConnected ? (user?.name || user?.login || 'GitHub account') : 'GitHub account'}</Text>
          <Text style={styles.accountDetail}>{isConnected ? `@${user?.login} · Connected` : 'Connect to access your repositories'}</Text>
        </View>
        <View style={[styles.status, isConnected && styles.statusConnected]}>
          <View style={[styles.statusDot, isConnected && styles.statusDotConnected]} />
          <Text style={styles.statusText}>{isConnected ? 'CONNECTED' : 'OFFLINE'}</Text>
        </View>
      </View>

      {isConnected ? (
        <View style={styles.connectionPanel}>
          <View style={styles.connectionStats}>
            <View style={styles.stat}><Text style={styles.statValue}>{user?.public_repos ?? '—'}</Text><Text style={styles.statLabel}>PUBLIC REPOS</Text></View>
            <View style={styles.statDivider} />
            <View style={styles.stat}><Text style={styles.statValue}>{user?.followers ?? '—'}</Text><Text style={styles.statLabel}>FOLLOWERS</Text></View>
          </View>
          <Pressable onPress={handleDisconnect} style={({ pressed }) => [styles.disconnectButton, pressed && { opacity: 0.75 }]}>
            <LogOut color={colors.danger} size={15} /><Text style={styles.disconnectText}>Disconnect account</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.connectPanel}>
          <Text style={styles.panelTitle}>Connect your GitHub account</Text>
          <Text style={styles.panelDescription}>Use GitHub Device Flow. No callback URL, domain, backend or client secret is needed. You approve access directly on GitHub.</Text>
          {!deviceAuth ? (
            <Pressable disabled={busy} onPress={handleConnect} style={({ pressed }) => [styles.connectButton, busy && styles.buttonDisabled, pressed && { opacity: 0.8 }]}>
              {busy ? <ActivityIndicator color="#11182D" size="small" /> : <Github color="#11182D" size={18} />}
              <Text style={styles.connectButtonText}>{busy ? 'Starting sign-in…' : 'Continue with GitHub'}</Text>
              {!busy ? <ExternalLink color="#11182D" size={15} /> : null}
            </Pressable>
          ) : (
            <View style={styles.verificationPanel}>
              <Text style={styles.codeLabel}>YOUR ONE-TIME VERIFICATION CODE</Text>
              <Text selectable style={styles.codeText}>{deviceAuth.user_code}</Text>
              <Text style={styles.panelDescription}>The code is temporary. Enter it only on github.com. You can long-press the code to select and copy it.</Text>
              <Pressable onPress={openVerificationPage} style={({ pressed }) => [styles.verifyButton, pressed && { opacity: 0.8 }]}>
                <ExternalLink color="#11182D" size={16} />
                <Text style={styles.connectButtonText}>Open GitHub to authorize</Text>
              </Pressable>
              <View style={styles.authProgress}>
                <ActivityIndicator color={colors.accent} size="small" />
                <Text style={styles.secureText}>{authStatus || 'Waiting for GitHub approval…'}</Text>
              </View>
              <Pressable onPress={handleCancel} style={styles.cancelAuthButton}>
                <X color={colors.muted} size={15} /><Text style={styles.cancelAuthText}>Cancel sign-in</Text>
              </Pressable>
            </View>
          )}
          <View style={styles.secureNote}><LockKeyhole color={colors.success} size={14} /><Text style={styles.secureText}>Your access token is stored using encrypted device storage.</Text></View>
        </View>
      )}

      {error ? <View style={styles.errorBox}><CircleAlert color={colors.danger} size={16} /><Text style={styles.errorText}>{error}</Text></View> : null}

      <Text style={styles.groupLabel}>WORKFLOW</Text>
      <View style={styles.prefCard}>
        <Text style={styles.rowTitle}>Default commit message</Text>
        <TextInput value={defaultCommitMessage} onChangeText={setDefaultCommitMessage} placeholder="Update project files" placeholderTextColor={colors.subtle} style={styles.prefInput} />
        <View style={styles.prefSwitch}>
          <View style={{ flex: 1, gap: 3 }}><Text style={styles.rowTitle}>Offline cache</Text><Text style={styles.rowDetail}>Show repositories, issues and notifications instantly and without a connection. Stored privately on this phone; deleted when you disconnect.</Text></View>
          <Switch value={offlineCache} onValueChange={setOfflineCache} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={offlineCache ? '#B4BEFF' : '#C5CCDA'} />
        </View>
        <Pressable onPress={() => Alert.alert('Clear saved data?', 'The offline cache is removed and reloaded from GitHub when you are online.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => { queryClient.clear(); void clearQueryCache(); } }])}><Text style={styles.noticeAction}>Clear offline data</Text></Pressable>
        <View style={styles.prefSwitch}>
          <View style={{ flex: 1, gap: 3 }}><Text style={styles.rowTitle}>Confirm destructive actions</Text><Text style={styles.rowDetail}>Ask before deleting files and branches.</Text></View>
          <Switch value={confirmDestructive} onValueChange={setConfirmDestructive} trackColor={{ false: colors.border, true: '#5364A6' }} thumbColor={confirmDestructive ? '#B4BEFF' : '#C5CCDA'} />
        </View>
      </View>
      <View style={styles.group}>
        <Pressable onPress={() => router.push('/history')}><SettingRow icon={<History color={colors.accent} size={18} />} title="Upload history" detail={`${history.length} saved upload${history.length === 1 ? '' : 's'} on this device`} /></Pressable>
        <Pressable onPress={() => downloadFolder ? Alert.alert('Download folder', `Downloads are saved to “${downloadFolder.name}”.`, [{ text: 'Keep', style: 'cancel' }, { text: 'Choose again next time', onPress: () => setDownloadFolder(null) }]) : Alert.alert('Download folder', 'You will be asked to pick a folder the first time you download.')}><SettingRow icon={<Download color={colors.accent} size={18} />} title="Download folder" detail={downloadFolder ? downloadFolder.name : 'Not chosen yet — asked on first download'} /></Pressable>
        <Pressable onPress={() => void checkRate()} disabled={!isConnected}><SettingRow icon={<Gauge color={colors.success} size={18} />} title="GitHub API usage" detail={rate || (isConnected ? 'Tap to check your remaining requests' : 'Connect GitHub to check')} last /></Pressable>
      </View>
      <Pressable onPress={() => Alert.alert('Reset app data?', `This clears ${favorites.length} favorite(s), upload history and preferences on this device. Your GitHub account stays connected.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Reset', style: 'destructive', onPress: resetAll }])} style={styles.resetRow}>
        <Trash2 color={colors.danger} size={14} /><Text style={styles.resetText}>Reset local app data</Text>
      </Pressable>

      <Text style={styles.groupLabel}>PREFERENCES</Text>
      <View style={styles.group}>
        <SettingRow icon={<Palette color={colors.accent} size={18} />} title="Appearance" detail="Dark theme enabled" />
        <SettingRow icon={<Bell color={colors.warning} size={18} />} title="Notifications" detail="Upload and sync notifications" last />
      </View>

      <Text style={styles.groupLabel}>SECURITY & ABOUT</Text>
      <View style={styles.group}>
        <SettingRow icon={<LockKeyhole color={colors.success} size={18} />} title="Credential storage" detail="Encrypted device storage (SecureStore)" />
        <SettingRow icon={<ShieldCheck color={colors.success} size={18} />} title="Permissions" detail="Profile and repository access" />
        <SettingRow icon={<Info color={colors.muted} size={18} />} title="Application version" detail="GitHub Manager v0.9.0 • Expo SDK 54" last />
      </View>
      <View style={styles.footerRow}><CheckCircle2 color={colors.success} size={14} /><Text style={styles.footer}>Device Flow authentication · v0.9.0</Text></View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  verificationPanel: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 13, gap: 11 },
  codeLabel: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.2, textAlign: 'center' },
  codeText: { color: colors.text, fontSize: 30, fontWeight: '900', letterSpacing: 5, textAlign: 'center', paddingVertical: 4 },
  verifyButton: { minHeight: 44, backgroundColor: '#B4BEFF', borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  authProgress: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 4 },
  cancelAuthButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  cancelAuthText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, padding: 15, borderRadius: 17, borderWidth: 1, borderColor: colors.border },
  accountIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 46, height: 46, borderRadius: 15, backgroundColor: colors.surfaceRaised },
  accountTitle: { color: colors.text, fontWeight: '800', fontSize: 13 },
  accountDetail: { color: colors.muted, fontSize: 10 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#263044', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 20 },
  statusConnected: { backgroundColor: '#173B34' },
  statusDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: colors.warning },
  statusDotConnected: { backgroundColor: colors.success },
  statusText: { color: '#C8D0DF', fontSize: 8, fontWeight: '900' },
  connectPanel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 17, padding: 15, gap: 11 },
  panelTitle: { color: colors.text, fontSize: 13, fontWeight: '900' },
  panelDescription: { color: colors.muted, fontSize: 10, lineHeight: 16 },
  connectButton: { minHeight: 46, backgroundColor: '#B4BEFF', borderRadius: 13, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  connectButtonText: { color: '#11182D', fontSize: 11, fontWeight: '900' },
  buttonDisabled: { opacity: 0.55 },
  secureNote: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  secureText: { color: colors.muted, fontSize: 9, flex: 1 },
  connectionPanel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 17, padding: 14, gap: 13 },
  connectionStats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  stat: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { color: colors.text, fontSize: 20, fontWeight: '900' },
  statLabel: { color: colors.subtle, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  statDivider: { height: 34, width: 1, backgroundColor: colors.border },
  noticeBox: { flexDirection: 'row', gap: 10, backgroundColor: '#3A2F17', borderRadius: 12, padding: 12 },
  noticeText: { color: '#F2D58B', fontSize: 10, lineHeight: 15 },
  noticeAction: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  disconnectButton: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  disconnectText: { color: colors.danger, fontSize: 10, fontWeight: '800' },
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#351F2A', borderWidth: 1, borderColor: '#663443' },
  errorText: { color: '#FFC4CB', fontSize: 10, lineHeight: 15, flex: 1 },
  prefCard: { backgroundColor: colors.surface, borderRadius: 17, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 11 },
  prefInput: { minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, color: colors.text, fontSize: 11 },
  prefSwitch: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  resetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 6 },
  resetText: { color: colors.danger, fontSize: 10, fontWeight: '800' },
  groupLabel: { color: colors.subtle, fontSize: 9, fontWeight: '900', letterSpacing: 1.5, marginBottom: -10, marginTop: 1 },
  group: { backgroundColor: colors.surface, borderRadius: 17, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 15 },
  rowIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.text, fontSize: 11, fontWeight: '800' },
  rowDetail: { color: colors.muted, fontSize: 9 },
  divider: { height: 1, backgroundColor: colors.border },
  footerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  footer: { color: colors.subtle, textAlign: 'center', fontSize: 10 }
});
