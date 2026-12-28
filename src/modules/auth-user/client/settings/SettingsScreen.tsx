'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  PLAN_CATALOG_ORDER,
  TIER_LIMITS,
  type BillingCycle,
  type EffectiveTier,
  type PaidTier,
  type TierLimits,
} from '@/src/shared/entitlements';
import styles from './SettingsScreen.module.css';

type TabId = 'billing' | 'family' | 'mcp' | 'account';

interface BillingStatusDto {
  guest: boolean;
  ownTier: EffectiveTier;
  inheritedFromFamilyTier: EffectiveTier | null;
  effectiveTier: EffectiveTier;
  limits: TierLimits;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  isFamilyOwner: boolean;
  stripeConfigured: boolean;
}

interface FamilyOverviewDto {
  hasFamily: boolean;
  isOwner: boolean;
  canManage: boolean;
  ownTier: EffectiveTier;
  effectiveTier: EffectiveTier;
  family: null | {
    id: string;
    name: string;
    maxSeats: number;
    usedSeats: number;
    owner: { id: string; name: string | null; email: string | null };
    members: Array<{ userId: string; role: string; name: string | null; email: string | null }>;
    invites: Array<{ id: string; email: string; expiresAt: string }>;
  };
}

interface McpKeysDto {
  allowed: boolean;
  hostedHttpAllowed: boolean;
  maxKeys: number;
  effectiveTier: EffectiveTier;
  keys: Array<{ id: string; name: string; keyPrefix: string; lastUsedAt: string | null; createdAt: string }>;
}

const VALID_TABS: TabId[] = ['billing', 'family', 'mcp', 'account'];

export function SettingsScreen() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') as TabId | null;
  const [tab, setTab] = useState<TabId>(initialTab && VALID_TABS.includes(initialTab) ? initialTab : 'billing');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [billing, setBilling] = useState<BillingStatusDto | null>(null);
  const [family, setFamily] = useState<FamilyOverviewDto | null>(null);
  const [mcp, setMcp] = useState<McpKeysDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);
  const [lastInviteEmailSent, setLastInviteEmailSent] = useState<boolean | null>(null);
  const [familyNameDraft, setFamilyNameDraft] = useState('');
  const [mcpKeyName, setMcpKeyName] = useState('Antigravity / Claude Desktop');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [mcpClientPreset, setMcpClientPreset] = useState<'claude' | 'antigravity' | 'offline' | 'local_node' | 'http'>('claude');

  const loadAll = useCallback(async () => {
    const bRes = await fetch('/api/billing/status');
    const bData = (await bRes.json()) as BillingStatusDto;
    setBilling(bData);

    if (!bData.guest) {
      const [fRes, mRes] = await Promise.all([fetch('/api/family'), fetch('/api/notes/mcp/keys')]);
      if (fRes.ok) {
        const fData = (await fRes.json()) as FamilyOverviewDto;
        setFamily(fData);
        if (fData.family?.name) setFamilyNameDraft(fData.family.name);
      }
      if (mRes.ok) {
        setMcp((await mRes.json()) as McpKeysDto);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const bRes = await fetch('/api/billing/status');
      const bData = (await bRes.json()) as BillingStatusDto;
      if (!active) return;
      setBilling(bData);

      if (!bData.guest) {
        const [fRes, mRes] = await Promise.all([fetch('/api/family'), fetch('/api/notes/mcp/keys')]);
        if (!active) return;
        if (fRes.ok) {
          const fData = (await fRes.json()) as FamilyOverviewDto;
          setFamily(fData);
          if (fData.family?.name) setFamilyNameDraft(fData.family.name);
        }
        if (mRes.ok) {
          setMcp((await mRes.json()) as McpKeysDto);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const startCheckout = async (tier: PaidTier) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, cycle }),
      });
      const data = (await res.json()) as { url?: string; mode?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Checkout failed.');
      if (data.mode === 'sandbox') {
        setNotice(`Plan updated to ${TIER_LIMITS[tier].label} (dev sandbox).`);
        await loadAll();
      } else if (data.url) {
        window.location.assign(data.url);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout failed.');
    } finally {
      setBusy(false);
    }
  };

  const openPortal = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not open billing portal.');
      if (data.url) window.location.assign(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Portal error.');
    } finally {
      setBusy(false);
    }
  };

  const sendFamilyInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setLastInviteUrl(null);
    setLastInviteEmailSent(null);
    try {
      const res = await fetch('/api/family/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail }),
      });
      const data = (await res.json()) as { inviteUrl?: string; emailSent?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error || 'Invite failed.');
      setLastInviteUrl(data.inviteUrl ?? null);
      setLastInviteEmailSent(Boolean(data.emailSent));
      setInviteEmail('');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invite failed.');
    } finally {
      setBusy(false);
    }
  };

  const createNewMcpKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreatedSecret(null);
    try {
      const res = await fetch('/api/notes/mcp/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: mcpKeyName }),
      });
      const data = (await res.json()) as { secret?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not create MCP key.');
      setCreatedSecret(data.secret ?? null);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'MCP key error.');
    } finally {
      setBusy(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.undone.one';
  const sampleKey = createdSecret ?? 'undone_mcp_YOUR_KEY_HERE';
  const configSnippet =
    mcpClientPreset === 'offline'
      ? JSON.stringify(
          {
            mcpServers: {
              'undone-notes-local': {
                command: 'npx',
                args: ['-y', '@undone/notes-mcp', '--dir', '/path/to/your/undone-notes-repo'],
              },
            },
          },
          null,
          2,
        )
      : mcpClientPreset === 'local_node'
        ? JSON.stringify(
            {
              mcpServers: {
                'undone-local-cli': {
                  command: 'node',
                  args: ['./packages/notes-mcp/dist/cli.js', '--key', sampleKey],
                },
              },
            },
            null,
            2,
          )
        : mcpClientPreset === 'http'
        ? JSON.stringify(
            {
              mcpServers: {
                'undone-notes-http': {
                  url: `${origin}/api/notes/mcp`,
                  headers: { Authorization: `Bearer ${sampleKey}` },
                },
              },
            },
            null,
            2,
          )
        : JSON.stringify(
            {
              mcpServers: {
                'undone-notes': {
                  command: 'npx',
                  args: ['-y', '@undone/notes-mcp', '--key', sampleKey, '--url', origin],
                },
              },
            },
            null,
            2,
          );

  return (
    <main className={styles.page}>
      <nav className={styles.topNav} aria-label="Settings navigation">
        <Link href="/settings" className={styles.topNavLink}>
          ← Back to Preferences
        </Link>
        <Link href="/home" className={styles.topNavLink}>
          Home
        </Link>
      </nav>

      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Account, Plans & Notes MCP</h1>
          <p className={styles.subtitle}>
            Manage your subscription, Pro+ / Elite+ Family seats, and local AI agent MCP connections.
          </p>
        </div>
        {billing && (
          <span className={styles.tierPill}>
            Current Tier: {billing.limits.label}
            {billing.inheritedFromFamilyTier ? ` (Inherited via Family)` : ''}
          </span>
        )}
      </div>

      {notice && <div className={styles.banner}>{notice}</div>}
      {error && <div className={`${styles.banner} ${styles.errorBanner}`}>{error}</div>}

      <div className={styles.tabs} role="tablist" aria-label="Settings sections">
        <button type="button" role="tab" aria-selected={tab === 'billing'} className={styles.tabBtn} onClick={() => setTab('billing')}>
          Plan & Billing
        </button>
        <button type="button" role="tab" aria-selected={tab === 'family'} className={styles.tabBtn} onClick={() => setTab('family')}>
          Family Plan
        </button>
        <button type="button" role="tab" aria-selected={tab === 'mcp'} className={styles.tabBtn} onClick={() => setTab('mcp')}>
          AI & Notes MCP
        </button>
        <button type="button" role="tab" aria-selected={tab === 'account'} className={styles.tabBtn} onClick={() => setTab('account')}>
          Quotas & Limits
        </button>
      </div>

      {tab === 'billing' && (
        <section>
          <div className={styles.cycleToggle}>
            <button
              type="button"
              className={`${styles.cycleBtn} ${cycle === 'monthly' ? styles.cycleBtnActive : ''}`}
              onClick={() => setCycle('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={`${styles.cycleBtn} ${cycle === 'yearly' ? styles.cycleBtnActive : ''}`}
              onClick={() => setCycle('yearly')}
            >
              Yearly (Save ~20%)
            </button>
          </div>

          <div className={styles.planGrid}>
            {PLAN_CATALOG_ORDER.map((tierId) => {
              const info = TIER_LIMITS[tierId];
              const isCurrent = billing?.ownTier === tierId || billing?.effectiveTier === tierId;
              const price = cycle === 'yearly' ? info.yearlyPriceUsd : info.monthlyPriceUsd;
              return (
                <article key={tierId} className={`${styles.card} ${isCurrent ? styles.cardCurrent : ''}`}>
                  <div>
                    <h3>{info.label}</h3>
                    <div className={styles.price}>
                      ${price}
                      <span className={styles.priceUnit}>/{cycle === 'yearly' ? 'yr' : 'mo'}</span>
                    </div>
                    <p>{info.tagline}</p>
                    <ul className={styles.featureList}>
                      <li>{info.cohortIntakesPer30Days} cohort builds / 30d</li>
                      <li>{info.aiTurnsPerHour} AI turns / hr</li>
                      <li>{Math.round(info.maxPdfBytes / (1024 * 1024))} MiB PDF uploads</li>
                      <li>{info.mcpCloudAllowed ? `${info.mcpMaxKeys} Notes MCP keys` : 'Local --dir MCP only'}</li>
                      {info.mcpHostedHttpAllowed && <li>Hosted Remote HTTP MCP</li>}
                      {info.isFamilyPlan && <li>Up to {info.maxFamilySeats} Family seats</li>}
                    </ul>
                  </div>

                  {tierId === 'FREE' ? (
                    <button type="button" className={styles.secondaryBtn} disabled>
                      {isCurrent ? 'Current Plan' : 'Included'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      disabled={busy || billing?.guest || billing?.ownTier === tierId}
                      onClick={() => void startCheckout(tierId)}
                    >
                      {billing?.ownTier === tierId ? 'Active Plan' : billing?.guest ? 'Sign in to Upgrade' : `Choose ${info.label}`}
                    </button>
                  )}
                </article>
              );
            })}
          </div>

          {billing && !billing.guest && billing.ownTier !== 'FREE' && (
            <div style={{ marginTop: 18 }}>
              <button type="button" className={styles.secondaryBtn} onClick={() => void openPortal()} disabled={busy}>
                Manage / Cancel Subscription
              </button>
            </div>
          )}
        </section>
      )}

      {tab === 'family' && (
        <section>
          {billing?.guest ? (
            <div className={styles.sectionCard}>Sign in with your own account to join or manage a Family Plan.</div>
          ) : !family?.hasFamily ? (
            <div className={styles.sectionCard}>
              <h3>No Family Plan Yet</h3>
              <p>Upgrade to <strong>Pro+ Family</strong> or <strong>Elite+ Family</strong> to invite up to 6 members who automatically inherit Pro or Elite benefits.</p>
              <button type="button" className={styles.primaryBtn} onClick={() => setTab('billing')}>
                View Family Plans
              </button>
            </div>
          ) : (
            <>
              <div className={styles.sectionCard}>
                <h3>
                  {family.family?.name} ({family.family?.usedSeats}/{family.family?.maxSeats} seats used)
                </h3>
                {family.canManage && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <input
                      aria-label="Family name"
                      className={styles.input}
                      value={familyNameDraft}
                      onChange={(e) => setFamilyNameDraft(e.target.value)}
                    />
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={async () => {
                        await fetch('/api/family', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ name: familyNameDraft }),
                        });
                        await loadAll();
                      }}
                    >
                      Save Name
                    </button>
                  </div>
                )}
              </div>

              {family.canManage && (
                <div className={styles.sectionCard}>
                  <h4>Invite a Family Member</h4>
                  <form onSubmit={sendFamilyInvite} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      type="email"
                      required
                      placeholder="family.member@example.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className={styles.input}
                    />
                    <button type="submit" className={styles.primaryBtn} disabled={busy}>
                      Create Invite Link
                    </button>
                  </form>
                  {lastInviteUrl && (
                    <div style={{ marginTop: 12 }}>
                      <p>
                        {lastInviteEmailSent
                          ? 'Invite email sent! You can also share this one-time invite link:'
                          : 'Share this one-time invite link:'}
                      </p>
                      <pre className={styles.codeBlock}>{lastInviteUrl}</pre>
                    </div>
                  )}
                </div>
              )}

              <div className={styles.sectionCard}>
                <h4>Members</h4>
                {family.family?.members.map((m) => (
                  <div key={m.userId} className={styles.row}>
                    <span>
                      <strong>{m.name || m.email || m.userId}</strong> ({m.role})
                    </span>
                    {(family.canManage && m.role !== 'OWNER') || (!family.isOwner && m.userId === billing?.limits.tier) ? null : null}
                    {m.role !== 'OWNER' && (family.canManage || m.email) && (
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={async () => {
                          await fetch(`/api/family/members/${encodeURIComponent(m.userId)}`, { method: 'DELETE' });
                          await loadAll();
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {tab === 'mcp' && (
        <section>
          <div className={styles.sectionCard}>
            <h3>Connect Your Local AI Agent (Claude, Antigravity, Cursor)</h3>
            <p>
              <code>@undone/notes-mcp</code> runs on your own machine and uses your own AI subscription—costing Undone $0 in LLM tokens.
              Free users can run open-source local-folder mode (<code>--dir</code>); Pro+ users unlock cloud Notes &amp; Cohort Creation MCP keys (<code>--key</code>) to organize notes, calibrate 12D chunk/lesson metrics &amp; ratings, and polish cohort settings; Elite+ users unlock Hosted Remote HTTP MCP.
            </p>

            {mcp?.allowed ? (
              <form onSubmit={createNewMcpKey} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                <input
                  aria-label="MCP key name"
                  value={mcpKeyName}
                  onChange={(e) => setMcpKeyName(e.target.value)}
                  className={styles.input}
                />
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  Create MCP Key ({mcp.keys.length}/{mcp.maxKeys})
                </button>
              </form>
            ) : (
              <button type="button" className={styles.primaryBtn} onClick={() => setTab('billing')}>
                Upgrade to Pro for Cloud Notes MCP Keys
              </button>
            )}

            {createdSecret && (
              <div style={{ marginTop: 12 }}>
                <p><strong>Copy your MCP key now</strong> (shown once):</p>
                <pre className={styles.codeBlock}>{createdSecret}</pre>
              </div>
            )}

            {mcp && mcp.keys.length > 0 && (
              <div style={{ marginTop: 16 }}>
                {mcp.keys.map((k) => (
                  <div key={k.id} className={styles.row}>
                    <span>
                      <strong>{k.name}</strong> — <code>{k.keyPrefix}...</code>
                    </span>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={async () => {
                        await fetch('/api/notes/mcp/keys', {
                          method: 'DELETE',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ keyId: k.id }),
                        });
                        await loadAll();
                      }}
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.sectionCard}>
            <h4>Client Configuration Snippet</h4>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('claude')}>
                Claude Desktop / Cursor (--key)
              </button>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('antigravity')}>
                Antigravity (--key)
              </button>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('offline')}>
                Offline Local Folder (--dir, Free)
              </button>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('local_node')}>
                Local Repo CLI (Node, no npm needed)
              </button>
              <button type="button" className={styles.secondaryBtn} onClick={() => setMcpClientPreset('http')}>
                Hosted HTTP (Elite)
              </button>
            </div>
            <pre className={styles.codeBlock}>{configSnippet}</pre>
            <p className={styles.subtitle} style={{ marginTop: 10 }}>
              Tip: Combine local folder access and cloud sync with hybrid flags:{' '}
              <code>--dir &lt;folder&gt; --key &lt;key&gt;</code>.
            </p>
          </div>
        </section>
      )}

      {tab === 'account' && billing && (
        <section className={styles.quotaGrid}>
          <div className={styles.quotaItem}>
            <strong>Cohort Builds (30d)</strong>
            <div>{billing.limits.cohortIntakesPer30Days}</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>AI Turns / Hour</strong>
            <div>{billing.limits.aiTurnsPerHour} ({billing.limits.maxConcurrentAiRuns} concurrent)</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>Max PDF Upload</strong>
            <div>{Math.round(billing.limits.maxPdfBytes / (1024 * 1024))} MiB ({billing.limits.pdfUploadsPerDay}/day)</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>Shared Notes</strong>
            <div>{billing.limits.maxSharedNotes} active notes</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>Study Rooms</strong>
            <div>{billing.limits.studyRoomMaxOpenStandalone} open (cap {billing.limits.studyRoomMaxCapacity})</div>
          </div>
          <div className={styles.quotaItem}>
            <strong>Notes MCP</strong>
            <div>{billing.limits.mcpHostedHttpAllowed ? 'Stdio + Hosted HTTP' : billing.limits.mcpCloudAllowed ? 'Stdio Cloud Lease' : 'Local --dir only'}</div>
          </div>
        </section>
      )}
    </main>
  );
}
