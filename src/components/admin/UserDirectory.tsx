import { collection, getDocs } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { rupees } from '../../data';
import { getAdminDb } from '../../lib/firebase';

type TimestampLike =
  | { toDate?: () => Date; seconds?: number }
  | string
  | Date
  | null
  | undefined;

type AdminUser = {
  uid: string;
  memberId: string;
  name: string;
  email: string;
  phone: string;
  dob: string;
  address: string;
  kycStatus: string;
  panLast4: string;
  aadhaarLast4: string;
  payoutHolder: string;
  payoutLast4: string;
  payoutIfsc: string;
  onboardingComplete: boolean;
  phoneVerified: boolean;
  emailVerified: boolean;
  notifications: boolean;
  marketingEmails: boolean;
  walletBalance: number;
  walletHeld: number;
  holdingsCount: number;
  investedTotal: number;
  createdAt: string;
  updatedAt: string;
  createdAtMs: number;
};

const value = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const last4 = (v: unknown): string => {
  const clean = String(v ?? '').replace(/\s+/g, '');
  return clean.length >= 4 ? clean.slice(-4) : '';
};

const dateMs = (v: TimestampLike): number => {
  if (!v) return 0;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string') {
    const parsed = new Date(v).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof v === 'object') {
    if (typeof v.toDate === 'function') {
      const parsed = v.toDate().getTime();
      return Number.isFinite(parsed) ? parsed : 0;
    }
    if (typeof v.seconds === 'number') return v.seconds * 1000;
  }
  return 0;
};

const dateLabel = (v: TimestampLike): string => {
  const ms = dateMs(v);
  if (!ms) return 'Not set';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const addressLabel = (v: unknown): string => {
  if (!v || typeof v !== 'object') return '';
  const a = v as Record<string, unknown>;
  return [a.line1, a.line2, a.landmark, a.city, a.state, a.postalCode, a.country]
    .map(value)
    .filter(Boolean)
    .join(', ');
};

const mapUser = (uid: string, data: Record<string, unknown>): AdminUser => {
  const profile = (data.profile ?? {}) as Record<string, unknown>;
  const kyc = (data.kyc ?? {}) as Record<string, unknown>;
  const payout = (kyc.payout ?? {}) as Record<string, unknown>;
  const authMeta = (data.authMeta ?? {}) as Record<string, unknown>;
  const settings = (data.settings ?? {}) as Record<string, unknown>;
  const status = value(kyc.status) || (data.onboardingComplete === true ? 'pending' : 'not started');

  return {
    uid,
    memberId: value(data.memberId),
    name: value(profile.name),
    email: value(profile.email),
    phone: value(profile.phoneE164),
    dob: value(profile.dob) || value(kyc.dob),
    address: addressLabel(profile.address),
    kycStatus: status,
    panLast4: last4(value(kyc.panLast4) || kyc.pan),
    aadhaarLast4: last4(value(kyc.aadhaarLast4)),
    payoutHolder: value(payout.holder),
    payoutLast4: last4(value(payout.accountLast4) || payout.accountNumber),
    payoutIfsc: value(payout.ifsc),
    onboardingComplete: data.onboardingComplete === true,
    phoneVerified: authMeta.phoneVerified === true,
    emailVerified: authMeta.emailVerified === true,
    notifications: settings.notifications !== false,
    marketingEmails: settings.marketingEmails === true,
    walletBalance: 0,
    walletHeld: 0,
    holdingsCount: 0,
    investedTotal: 0,
    createdAt: dateLabel(data.createdAt as TimestampLike),
    updatedAt: dateLabel(data.updatedAt as TimestampLike),
    createdAtMs: dateMs(data.createdAt as TimestampLike),
  };
};

const statusTone = (status: string): string => {
  const s = status.toLowerCase();
  if (s === 'verified') return 'is-verified';
  if (s === 'rejected' || s === 'resubmit') return 'is-rejected';
  if (s === 'pending') return 'is-pending';
  return 'is-neutral';
};

export function UserDirectory() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [userSnap, walletSnap, holdingSnap] = await Promise.all([
        getDocs(collection(getAdminDb(), 'users')),
        getDocs(collection(getAdminDb(), 'wallets')).catch(() => null),
        getDocs(collection(getAdminDb(), 'holdings')).catch(() => null),
      ]);

      const wallets = new Map<string, { balance: number; held: number }>();
      walletSnap?.docs.forEach((d) => {
        const w = d.data() as Record<string, unknown>;
        wallets.set(d.id, { balance: Number(w.balance ?? 0), held: Number(w.held ?? 0) });
      });

      const holdings = new Map<string, { count: number; invested: number }>();
      holdingSnap?.docs.forEach((d) => {
        const h = d.data() as Record<string, unknown>;
        const ownerUid = value(h.ownerUid);
        if (!ownerUid) return;
        const row = holdings.get(ownerUid) ?? { count: 0, invested: 0 };
        row.count += 1;
        row.invested += Number(h.totalPaid ?? 0);
        holdings.set(ownerUid, row);
      });

      const rows = userSnap.docs.map((d) => {
        const row = mapUser(d.id, d.data() as Record<string, unknown>);
        const wallet = wallets.get(d.id);
        const holding = holdings.get(d.id);
        return {
          ...row,
          walletBalance: wallet?.balance ?? 0,
          walletHeld: wallet?.held ?? 0,
          holdingsCount: holding?.count ?? 0,
          investedTotal: holding?.invested ?? 0,
        };
      });
      rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
      setUsers(rows);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load members.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.name, u.email, u.phone, u.memberId, u.uid, u.kycStatus, u.payoutIfsc]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [query, users]);

  return (
    <section className="admin-users" aria-labelledby="admin-users-title">
      <div className="admin-users__head">
        <div>
          <p className="eyebrow">Members</p>
          <h2 className="h3" id="admin-users-title">
            User directory
          </h2>
          <p className="tiny">
            Read-only view of stored member records. Full PAN, Aadhaar and account numbers are masked.
          </p>
        </div>
        <div className="admin-users__tools">
          <label className="field-label" htmlFor="admin-user-search">
            Search
          </label>
          <input
            id="admin-user-search"
            className="field"
            placeholder="Name, phone, email, member ID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="btn btn--sm btn--light" onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <p className="tiny" style={{ marginTop: 12, color: '#a33b2e' }}>
          {error}
        </p>
      )}

      {loading && users.length === 0 && <p className="body">Loading members...</p>}

      {!loading && !error && users.length === 0 && (
        <p className="body">No member records yet.</p>
      )}

      {users.length > 0 && (
        <p className="tiny admin-users__count">
          {shown.length} of {users.length} member{users.length === 1 ? '' : 's'}
        </p>
      )}

      <div className="admin-users__grid">
        {shown.map((u) => (
          <article className="admin-user" key={u.uid}>
            <header className="admin-user__head">
              <div>
                <h3 className="admin-user__name">{u.name || 'Unnamed member'}</h3>
                <p className="tiny">
                  {u.memberId || 'No member ID'}
                  {u.email ? ` · ${u.email}` : ''}
                </p>
              </div>
              <span className={`admin-user__status ${statusTone(u.kycStatus)}`}>
                KYC {u.kycStatus}
              </span>
            </header>

            <dl className="admin-user__rows">
              <div>
                <dt>Phone</dt>
                <dd>{u.phone || 'Not set'}</dd>
              </div>
              <div>
                <dt>Date of birth</dt>
                <dd>{u.dob || 'Not set'}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>{u.address || 'Not set'}</dd>
              </div>
              <div>
                <dt>PAN</dt>
                <dd>{u.panLast4 ? `••••${u.panLast4}` : 'Not on file'}</dd>
              </div>
              <div>
                <dt>Aadhaar</dt>
                <dd>{u.aadhaarLast4 ? `•••• •••• ${u.aadhaarLast4}` : 'Not on file'}</dd>
              </div>
              <div>
                <dt>Payout</dt>
                <dd>
                  {u.payoutHolder || 'Not set'}
                  {u.payoutLast4 ? ` · •••• ${u.payoutLast4}` : ''}
                  {u.payoutIfsc ? ` · ${u.payoutIfsc}` : ''}
                </dd>
              </div>
              <div>
                <dt>Onboarding</dt>
                <dd>{u.onboardingComplete ? 'Complete' : 'Incomplete'}</dd>
              </div>
              <div>
                <dt>Wallet</dt>
                <dd>
                  {rupees(u.walletBalance)} available
                  {u.walletHeld > 0 ? ` · ${rupees(u.walletHeld)} held` : ''}
                </dd>
              </div>
              <div>
                <dt>Holdings</dt>
                <dd>
                  {u.holdingsCount} {u.holdingsCount === 1 ? 'fraction' : 'fractions'} · {rupees(u.investedTotal)}
                </dd>
              </div>
              <div>
                <dt>Verified</dt>
                <dd>
                  {u.phoneVerified ? 'Phone' : 'Phone not verified'}
                  {u.emailVerified ? ' · Email' : ''}
                </dd>
              </div>
              <div>
                <dt>Notifications</dt>
                <dd>
                  {u.notifications ? 'On' : 'Off'}
                  {u.marketingEmails ? ' · Marketing on' : ''}
                </dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>{u.createdAt}</dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd>{u.updatedAt}</dd>
              </div>
              <div>
                <dt>UID</dt>
                <dd className="admin-user__mono">{u.uid}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}
