import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  deleteField,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LocationPicker, type LocationPickerValue } from '../components/LocationMap';
import { LogoMark } from '../components/Logo';
import { Reveal } from '../components/Reveal';
import { UserDirectory } from '../components/admin/UserDirectory';
import { useEstates } from '../lib/estates';
import { firebaseConfigured, getAdminAuth, getAdminDb, getAdminStorage } from '../lib/firebase';

type FractionRow = { label: string; price: string; units: string };

const emptyForm = {
  slug: '',
  name: '',
  shortName: '',
  place: '',
  state: 'Karnataka',
  status: 'open',
  summary: '',
  image: '',
  valuation: '',
  targetIrr: '14',
  holdMonths: '72',
  areaAcres: '',
  kind: 'Managed farmland',
  mood: '',
  areaSqft: '',
  map: 'nandi',
  description: '',
  specs: '',
  gallery: '',
  showShare: true,
  bedrooms: '2',
  sizeLabel: '',
  bathrooms: '2',
  capacity: '',
  amenities: '',
  rentalYield: '6-8%',
  bookingNote: '',
};

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// One unpublished property draft at a time, kept in this browser so it
// survives a closed tab. Closing the "Add a property" modal with anything
// typed parks the contents here; saving or deleting clears it.
const DRAFT_KEY = 'greenlakes:property-draft';

type Draft = {
  form: typeof emptyForm;
  fractions: FractionRow[];
  location: LocationPickerValue | null;
  savedAt: number;
};

const freshFractions = (): FractionRow[] => [
  { label: '1/2', price: '', units: '2' },
  { label: '1/4', price: '', units: '2' },
  { label: '1/6', price: '', units: '2' },
  { label: '1/12', price: '', units: '6' },
];

const readDraft = (): Draft | null => {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Draft> | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.form) return null;
    const source = parsed.form as Record<string, unknown>;
    const form = { ...emptyForm } as Record<string, string | boolean>;
    for (const key of Object.keys(emptyForm) as (keyof typeof emptyForm)[]) {
      const v = source[key];
      if (v === undefined || v === null) continue;
      form[key] = typeof emptyForm[key] === 'boolean' ? Boolean(v) : String(v);
    }
    const fractions =
      Array.isArray(parsed.fractions) && parsed.fractions.length > 0
        ? parsed.fractions.map((f) => ({
            label: String(f?.label ?? ''),
            price: String(f?.price ?? ''),
            units: String(f?.units ?? ''),
          }))
        : freshFractions();
    const rawLoc = parsed.location as LocationPickerValue | null | undefined;
    const location =
      rawLoc && Number.isFinite(rawLoc.lat) && Number.isFinite(rawLoc.lng)
        ? { lat: rawLoc.lat, lng: rawLoc.lng }
        : null;
    return {
      form: form as typeof emptyForm,
      fractions,
      location,
      savedAt: Number(parsed.savedAt ?? 0) || 0,
    };
  } catch {
    return null;
  }
};

const shareFromLabel = (label: string): number | null => {
  const m = label.trim().match(/^1\s*\/\s*(\d+)$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? 1 / n : null;
};

export function SignIn() {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { estates, soldOut } = useEstates();
  const [editing, setEditing] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [fractions, setFractions] = useState<FractionRow[]>(freshFractions);
  const [draft, setDraft] = useState<Draft | null>(readDraft);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [location, setLocation] = useState<LocationPickerValue | null>(null);
  const [uploads, setUploads] = useState<
    { id: string; name: string; progress: number; url?: string; error?: string }[]
  >([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [tab, setTab] = useState<'properties' | 'members'>('properties');

  const slugForUpload = editing ?? slugify(form.name) ?? 'unsorted';

  const uploadFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const storage = getAdminStorage();
    Array.from(files)
      .filter((f) => f.type.startsWith('image/'))
      .forEach((file) => {
        const id = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
        const safeName = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-');
        const path = `estate-photos/${slugForUpload}/${Date.now()}-${safeName}`;
        setUploads((prev) => [...prev, { id, name: file.name, progress: 0 }]);
        const task = uploadBytesResumable(ref(storage, path), file, { contentType: file.type });
        task.on(
          'state_changed',
          (snap) => {
            const progress = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
            setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, progress } : u)));
          },
          (err) => {
            setUploads((prev) =>
              prev.map((u) => (u.id === id ? { ...u, error: err.message } : u)),
            );
          },
          () => {
            void getDownloadURL(task.snapshot.ref).then((url) => {
              setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, progress: 100, url } : u)));
              setForm((f) => ({
                ...f,
                gallery: f.gallery.trim() ? `${f.gallery.trim()}\n${url}` : url,
              }));
            });
          },
        );
      });
    if (fileRef.current) fileRef.current.value = '';
  };

  const galleryUrls = form.gallery.split('\n').map((s) => s.trim()).filter(Boolean);

  useEffect(() => {
    if (!firebaseConfigured) {
      setChecking(false);
      return;
    }
    const unsub = onAuthStateChanged(getAdminAuth(), async (u) => {
      setUser(u);
      if (!u) {
        setIsAdmin(false);
        setChecking(false);
        return;
      }
      try {
        const token = await u.getIdTokenResult();
        const role = (token.claims.role as string | undefined) ?? '';
        setIsAdmin(['admin', 'super_admin', 'operations'].includes(role));
      } catch {
        setIsAdmin(false);
      }
      setChecking(false);
    });
    return unsub;
  }, []);

  // Lock page scroll while the property modal is open.
  useEffect(() => {
    document.body.style.overflow = modalOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [modalOpen]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const cred = await signInWithEmailAndPassword(getAdminAuth(), email.trim(), password);
      const token = await cred.user.getIdTokenResult();
      const role = (token.claims.role as string | undefined) ?? '';
      if (!['admin', 'super_admin', 'operations'].includes(role)) {
        await signOut(getAdminAuth());
        setError('This account is not an admin. Ask for the admin role first.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const all = [...estates, ...soldOut.map((s) => ({ ...s }))];
  const openCount = estates.filter((e) => e.status === 'open').length;

  const clearDraft = () => {
    setDraft(null);
    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* storage unavailable, nothing to clear */
    }
  };

  const isDirty = () => {
    const formChanged = (Object.keys(emptyForm) as (keyof typeof emptyForm)[]).some(
      (k) => form[k] !== emptyForm[k],
    );
    const defaults = freshFractions();
    const fractionsChanged =
      fractions.length !== defaults.length ||
      fractions.some(
        (f, i) =>
          f.label !== defaults[i].label ||
          f.price !== defaults[i].price ||
          f.units !== defaults[i].units,
      );
    return formChanged || fractionsChanged || location !== null;
  };

  const closeModal = () => {
    if (saving) return;
    // Only "new property" input becomes a draft. Editing an existing home
    // already has a record in Firestore and is left untouched on close.
    if (!editing && isDirty()) {
      const next: Draft = { form, fractions, location, savedAt: Date.now() };
      setDraft(next);
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
      } catch {
        setError('Could not keep a draft: this browser blocked local storage.');
      }
    }
    setModalOpen(false);
  };

  const deleteDraft = () => {
    clearDraft();
    setNotice('Draft deleted.');
    setError(null);
  };

  // Keep a background copy while the add form is being filled in, so a
  // browser crash or accidental tab close does not lose the typing. The
  // visible Draft card only appears once the modal is closed.
  useEffect(() => {
    if (!modalOpen || editing) return;
    if (!isDirty()) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ form, fractions, location, savedAt: Date.now() }),
        );
      } catch {
        /* storage full or blocked, the close-time save will retry */
      }
    }, 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalOpen, editing, form, fractions, location]);

  const startAdd = () => {
    setEditing(null);
    setUploads([]);
    if (draft) {
      // Reopening the add form continues the parked draft rather than
      // silently overwriting it with a blank sheet.
      setForm(draft.form);
      setFractions(draft.fractions.length > 0 ? draft.fractions : freshFractions());
      setLocation(draft.location);
    } else {
      setForm(emptyForm);
      setFractions(freshFractions());
      setLocation(null);
    }
    setNotice(null);
    setModalOpen(true);
  };

  // Escape closes the modal exactly like the Close button, so a parked
  // draft behaves the same whichever way the form is dismissed.
  const closeOnEscape = useRef<() => void>(() => {});
  closeOnEscape.current = closeModal;
  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeOnEscape.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const startEdit = async (slug: string) => {
    try {
      const db = getAdminDb();
      const ref = doc(db, 'estates', slug);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        setError('That property is not in Firestore yet. It only lives in the bundled list.');
        return;
      }
      const v = snap.data() as Record<string, unknown>;
      const fSnap = await getDocs(collection(db, 'estates', slug, 'fractions'));
      setEditing(slug);
      setLocation(
        (() => {
          const l = (v.location ?? {}) as Record<string, unknown>;
          const lat = Number(l.lat ?? l.latitude ?? NaN);
          const lng = Number(l.lng ?? l.longitude ?? NaN);
          return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
        })(),
      );
      setForm({
        slug,
        name: String(v.name ?? ''),
        shortName: String(v.shortName ?? ''),
        place: String(v.place ?? ''),
        state: String(v.state ?? 'Karnataka'),
        status: String(v.status ?? 'open'),
        summary: String(v.summary ?? ''),
        image: String(v.image ?? ''),
        valuation: String(v.valuation ?? ''),
        targetIrr: String(v.targetIrr ?? ''),
        holdMonths: String(v.holdMonths ?? ''),
        areaAcres: String(v.areaAcres ?? ''),
        kind: String(v.kind ?? 'Managed farmland'),
        mood: String(v.mood ?? ''),
        areaSqft: String(v.areaSqft ?? ''),
        map: String(v.map ?? 'nandi'),
        description: Array.isArray(v.about) ? (v.about as string[]).join('\n\n') : '',
        specs: Array.isArray(v.specs)
          ? (v.specs as Record<string, unknown>[]).map((s) => `${s.label}: ${s.value}`).join('\n')
          : '',
        gallery: Array.isArray(v.gallery)
          ? (v.gallery as Record<string, unknown>[]).map((g) => String(g.src ?? '')).filter(Boolean).join('\n')
          : '',
        showShare: v.showShare !== false,
        bedrooms: String(v.bedrooms ?? ''),
        sizeLabel: String(v.sizeLabel ?? ''),
        bathrooms: String(v.bathrooms ?? ''),
        capacity: String(v.capacity ?? ''),
        amenities: Array.isArray(v.amenities) ? (v.amenities as string[]).join(', ') : '',
        rentalYield: String(v.rentalYield ?? ''),
        bookingNote: String(v.bookingNote ?? ''),
      });
      setFractions(
        fSnap.docs.map((d) => {
          const fv = d.data() as Record<string, unknown>;
          return {
            label: String(fv.label ?? ''),
            price: String(fv.price ?? ''),
            units: String((fv.totalUnits as number | undefined) ?? ''),
          };
        }),
      );
      setNotice(null);
      setModalOpen(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load that property.');
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const slug = editing ?? slugify(form.name);
      if (!slug) throw new Error('Give the property a name first.');
      if (!form.name.trim() || !form.place.trim()) throw new Error('Name and place are required.');
      const valuation = Number(form.valuation);
      if (!valuation || valuation <= 0) throw new Error('Valuation must be a number above zero.');

      const parsed = fractions
        .filter((f) => f.label.trim() && f.price.trim())
        .map((f) => {
          const share = shareFromLabel(f.label);
          if (share === null) throw new Error(`Fraction "${f.label}" must look like 1/12.`);
          const price = Math.round(Number(f.price));
          if (!price || price <= 0) throw new Error(`Price for ${f.label} must be above zero.`);
          const totalUnits = Math.max(1, Math.round(Number(f.units) || 1));
          return { id: slugify(f.label), label: f.label.trim(), share, price, totalUnits };
        });

      if (form.status !== 'sold-out' && parsed.length === 0) {
        throw new Error('Add at least one fraction with a price before publishing.');
      }

      const db = getAdminDb();
      const ref = doc(db, 'estates', slug);
      const existing = editing ? await getDoc(ref) : null;
      const prev = existing?.exists() ? (existing.data() as Record<string, unknown>) : {};
      const prevSold = new Map<string, number>();
      if (existing?.exists()) {
        const fSnap = await getDocs(collection(db, 'estates', slug, 'fractions'));
        for (const d of fSnap.docs) {
          const fv = d.data() as Record<string, unknown>;
          prevSold.set(d.id, Number(fv.soldUnits ?? 0));
          if (!parsed.some((p) => p.id === d.id)) {
            await deleteDoc(doc(db, 'estates', slug, 'fractions', d.id));
          }
        }
      }

      const description = form.description.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
      const specs = form.specs
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const i = line.indexOf(':');
          return i > 0
            ? { label: line.slice(0, i).trim(), value: line.slice(i + 1).trim() }
            : { label: line, value: '' };
        })
        .filter((s) => s.label && s.value);
      const gallery = form.gallery
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((src) => ({ src, alt: form.name.trim() }));

      await setDoc(
        ref,
        {
          slug,          name: form.name.trim(),
          shortName: (form.shortName || form.name).trim(),
          place: form.place.trim(),
          state: form.state.trim(),
          status: form.status,
          summary: form.summary.trim(),
          image: form.image.trim() || gallery[0]?.src || '',
          imageAlt: form.name.trim(),
          valuation,
          targetIrr: Number(form.targetIrr) || 0,
          holdMonths: Number(form.holdMonths) || 0,
          areaAcres: Number(form.areaAcres) || 0,
          areaSqft: Number(form.areaSqft) || 0,
          kind: form.kind.trim() || 'Managed farmland',
          mood: form.mood.trim(),
          map: form.map.trim() === 'alibaug' ? 'alibaug' : 'nandi',
          about: description.length > 0 ? description : [form.summary.trim()].filter(Boolean),
          specs,
          gallery,
          showShare: form.showShare,
          bedrooms: form.bedrooms.trim(),
          sizeLabel: form.sizeLabel.trim(),
          bathrooms: form.bathrooms.trim(),
          capacity: form.capacity.trim(),
          amenities: form.amenities.split(',').map((a) => a.trim()).filter(Boolean),
          rentalYield: form.rentalYield.trim(),
          bookingNote: form.bookingNote.trim(),
          subscribedPct: Number(prev.subscribedPct ?? 0),
          spv: String(prev.spv ?? ''),
          ...(location && Number.isFinite(location.lat) && Number.isFinite(location.lng)
            ? { location: { lat: location.lat, lng: location.lng } }
            : { location: deleteField() }),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      if (form.status === 'sold-out') {
        const fSnap = await getDocs(collection(db, 'estates', slug, 'fractions'));
        for (const d of fSnap.docs) await deleteDoc(doc(db, 'estates', slug, 'fractions', d.id));
      } else {
        if (parsed.length === 0) throw new Error('Add at least one fraction with a price.');
        for (const p of parsed) {
          await setDoc(doc(db, 'estates', slug, 'fractions', p.id), {
            id: p.id,
            label: p.label,
            share: p.share,
            price: p.price,
            totalUnits: p.totalUnits,
            soldUnits: prevSold.get(p.id) ?? 0,
          });
        }
      }
      setNotice(editing ? `Saved ${form.name}.` : `Added ${form.name}. It is live in the site catalogue now.`);
      setEditing(null);
      setForm(emptyForm);
      setUploads([]);
      if (!editing) clearDraft();
      setModalOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const set =
    (k: keyof typeof emptyForm) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  if (!firebaseConfigured) {
    return (
      <div className="container" style={{ paddingTop: 60, paddingBottom: 80, maxWidth: 720 }}>
        <LogoMark size={44} />
        <h1 className="display" style={{ marginTop: 24 }}>Admin sign-in is not configured.</h1>
        <p className="body" style={{ marginTop: 12 }}>
          Add the web Firebase values to greenlakes-ui/.env: VITE_FIREBASE_API_KEY,
          VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID.
          They come from the Firebase console under Project settings, Your apps, Web app.
        </p>
        <Link className="btn" to="/" style={{ marginTop: 20 }}>Back home</Link>
      </div>
    );
  }

  if (checking) {
    return (
      <div className="container" style={{ paddingTop: 80, paddingBottom: 80 }}>
        <p className="body">Checking session…</p>
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="container auth">
        <div>
          <Reveal>
            <LogoMark size={44} />
            <h1 className="display" style={{ fontSize: 'clamp(2.2rem, 4vw, 3.2rem)', marginTop: 24, maxWidth: '12ch' }}>
              Admin sign-in.
            </h1>
            <p className="body" style={{ marginTop: 12, maxWidth: '38ch' }}>
              This area is for the Green Lakes team. Sign in with your admin
              account to manage property listings and view the member directory.
            </p>
          </Reveal>
          <Reveal delay={1}>
            <div className="chart-card" style={{ marginTop: 30, padding: 'clamp(20px, 3vw, 30px)' }}>
              <form onSubmit={login}>
                <h2 className="h3">Sign in as admin</h2>
                <label className="field-label" htmlFor="admin-email" style={{ display: 'block', marginTop: 20 }}>
                  Work email
                </label>
                <input
                  id="admin-email" type="email" required className="field" autoComplete="email"
                  placeholder="you@greenlakes.in" value={email} onChange={(e) => setEmail(e.target.value)}
                />
                <label className="field-label" htmlFor="admin-password" style={{ display: 'block', marginTop: 14 }}>
                  Password
                </label>
                <input
                  id="admin-password" type="password" required className="field" autoComplete="current-password"
                  placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)}
                />
                {error && <p className="tiny" style={{ marginTop: 12, color: '#a33b2e' }}>{error}</p>}
                <button className="btn" type="submit" disabled={busy} style={{ width: '100%', marginTop: 20 }}>
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
                <p className="tiny" style={{ marginTop: 12 }}>
                  Accounts need the admin role. Member logins are turned away here.
                </p>
              </form>
            </div>
          </Reveal>
        </div>
        <Reveal className="auth__media" delay={1}>
          <img src="/plot-photos/property1/1.jpeg" alt="Farm villa with pool and lawns" width="1200" height="1500" />
        </Reveal>
      </div>
    );
  }

  return (
    <div className="container admin-shell">
      <header className="admin-header">
        <div className="admin-header__brand">
          <LogoMark size={36} />
          <div>
            <p className="admin-header__eyebrow">Green Lakes</p>
            <h1 className="admin-header__title">Admin</h1>
            <p className="tiny admin-header__meta">Signed in as {user.email}</p>
          </div>
        </div>
        <div className="admin-header__side">
          <div className="admin-summary" aria-label="Catalogue summary">
            <span><strong>{all.length}</strong> properties</span>
            <span><strong>{openCount}</strong> open</span>
            <span><strong>{soldOut.length}</strong> sold out</span>
          </div>
          <button className="btn btn--sm btn--light" type="button" onClick={() => { void signOut(getAdminAuth()); }}>
            Sign out
          </button>
        </div>
      </header>

      <div className="admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'properties'}
          className="admin-tab"
          onClick={() => setTab('properties')}
        >
          Properties
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'members'}
          className="admin-tab"
          onClick={() => setTab('members')}
        >
          Members
        </button>
      </div>

      {error && <p className="admin-message is-error">{error}</p>}
      {notice && <p className="admin-message is-success">{notice}</p>}

      {tab === 'properties' ? (
        <section className="admin-panel" aria-labelledby="admin-properties-title">
          <div className="admin-panel__head">
            <div>
              <p className="eyebrow">Catalogue</p>
              <h2 className="h3" id="admin-properties-title">Properties</h2>
              <p className="tiny">Open a live page or edit the listing details.</p>
            </div>
            <button type="button" className="btn" onClick={startAdd}>
              Add a property
            </button>
          </div>

          {draft && (
            <div className="draft-card admin-draft">
              <div style={{ flex: 1, minWidth: 220 }}>
                <span className="draft-card__tag">Draft</span>
                <strong style={{ marginLeft: 8 }}>
                  {draft.form.name.trim() || 'Untitled property'}
                </strong>
                <div className="tiny" style={{ marginTop: 4 }}>
                  {draft.form.place.trim() ? `${draft.form.place.trim()} · ` : ''}
                  {draft.savedAt > 0
                    ? `last edited ${new Date(draft.savedAt).toLocaleString('en-IN')}`
                    : 'not published'}
                </div>
              </div>
              <button type="button" className="btn btn--sm" onClick={startAdd}>
                Continue draft
              </button>
              <button type="button" className="btn btn--sm btn--light" onClick={deleteDraft}>
                Delete draft
              </button>
            </div>
          )}

          <div className="admin-property-list">
            {all.map((e) => (
              <article key={e.slug} className="admin-property">
                <div className="admin-property__body">
                  <h3 className="admin-property__name">{e.name}</h3>
                  <p className="tiny admin-property__meta">
                    {e.place} · {'status' in e ? (e as { status: string }).status : 'sold out'}
                  </p>
                </div>
                <div className="admin-property__actions">
                  <Link className="btn btn--sm btn--light" to={`/estates/${e.slug}`}>
                    View page
                  </Link>
                  <button type="button" className="btn btn--sm" onClick={() => { void startEdit(e.slug); }}>
                    Edit
                  </button>
                </div>
              </article>
            ))}
            {all.length === 0 && (
              <p className="body admin-empty">No properties yet. Add the first one above.</p>
            )}
          </div>
        </section>
      ) : (
        <section className="admin-panel" aria-label="Members">
          <UserDirectory />
        </section>
      )}

          {modalOpen && (
            <div className="gl-modal" role="dialog" aria-modal="true" aria-label={editing ? 'Edit property' : 'Add property'}>
              <div className="gl-modal__backdrop" onClick={closeModal} />
              <div className="gl-modal__card">
                <div className="gl-modal__head">
                  <h2 className="h3" style={{ margin: 0 }}>
                    {editing
                      ? `Editing ${form.name || editing}`
                      : draft
                        ? `Draft · ${form.name.trim() || 'Untitled property'}`
                        : 'New property'}
                  </h2>
                  <button type="button" className="btn btn--sm btn--light" onClick={closeModal} disabled={saving}>
                    Close
                  </button>
                </div>
                <form onSubmit={save}>
                  <div className="gl-modal__body" style={{ display: 'grid', gap: 12 }}>
                    {draft && !editing && (
                      <p className="tiny">
                        This is a saved draft. Closing without publishing keeps it in the Draft card below, ready to continue later.
                      </p>
                    )}
                    <p className="tiny">Charts keep the bundled land-use and valuation series unless the property already has its own. New properties show simple defaults.</p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label className="field-label" htmlFor="f-name">Property name *</label>
                  <input id="f-name" className="field" required value={form.name} onChange={set('name')} placeholder="By The Creek Holiday Home" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-short">Short name</label>
                  <input id="f-short" className="field" value={form.shortName} onChange={set('shortName')} placeholder="By The Creek" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-place">Place *</label>
                  <input id="f-place" className="field" required value={form.place} onChange={set('place')} placeholder="Near Chikkaballapur, Karnataka" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-state">State</label>
                  <input id="f-state" className="field" value={form.state} onChange={set('state')} />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-status">Status</label>
                  <select id="f-status" className="field" value={form.status} onChange={set('status')}>
                    <option value="open">Open</option>
                    <option value="coming-soon">Coming soon</option>
                    <option value="sold-out">Sold out</option>
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor="f-valuation">Valuation (Rs) *</label>
                  <input id="f-valuation" className="field" required inputMode="numeric" value={form.valuation} onChange={set('valuation')} placeholder="71500000" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-kind">Kind</label>
                  <input id="f-kind" className="field" value={form.kind} onChange={set('kind')} placeholder="Managed farmland" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-map">Map drawing</label>
                  <input id="f-map" className="field" value={form.map} onChange={set('map')} placeholder="nandi or alibaug" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-mood">Mood line</label>
                  <input id="f-mood" className="field" value={form.mood} onChange={set('mood')} placeholder="Mango orchards below the hills" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-sqft">Area (sq ft)</label>
                  <input id="f-sqft" className="field" inputMode="numeric" value={form.areaSqft} onChange={set('areaSqft')} />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-acres">Area (acres)</label>
                  <input id="f-acres" className="field" inputMode="decimal" value={form.areaAcres} onChange={set('areaAcres')} />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-tirr">Target IRR %</label>
                  <input id="f-tirr" className="field" inputMode="numeric" value={form.targetIrr} onChange={set('targetIrr')} />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-hold">Hold (months)</label>
                  <input id="f-hold" className="field" inputMode="numeric" value={form.holdMonths} onChange={set('holdMonths')} />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-bed">Bedrooms</label>
                  <input id="f-bed" className="field" value={form.bedrooms} onChange={set('bedrooms')} />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-size">Property size</label>
                  <input id="f-size" className="field" value={form.sizeLabel} onChange={set('sizeLabel')} placeholder="12,500 Sq.ft." />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-bath">Bathrooms</label>
                  <input id="f-bath" className="field" value={form.bathrooms} onChange={set('bathrooms')} />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-cap">Capacity</label>
                  <input id="f-cap" className="field" value={form.capacity} onChange={set('capacity')} placeholder="4 Adults, 2 Kids" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-yield">Rental yield</label>
                  <input id="f-yield" className="field" value={form.rentalYield} onChange={set('rentalYield')} placeholder="6-8%" />
                </div>
              </div>

              <div>
                <label className="field-label" htmlFor="f-summary">Summary</label>
                <textarea id="f-summary" className="field" rows={3} value={form.summary} onChange={set('summary')} />
              </div>
              <div>
                <label className="field-label" htmlFor="f-desc">About paragraphs (blank line between each)</label>
                <textarea id="f-desc" className="field" rows={4} value={form.description} onChange={set('description')} />
              </div>
              <div>
                <label className="field-label">Upload photos</label>
                <label
                  className={`upload-drop${dragOver ? ' is-over' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    uploadFiles(e.dataTransfer.files);
                  }}
                >
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => uploadFiles(e.target.files)}
                  />
                  <strong>Choose photos</strong>
                  <span>or drag them here. JPG or PNG, any size.</span>
                </label>
                <p className="tiny" style={{ marginTop: 6 }}>
                  Uploaded photos land in Storage and are added to the gallery list below automatically.
                </p>
                {uploads.length > 0 && (
                  <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                    {uploads.map((u) => (
                      <div key={u.id} className="chart-card" style={{ padding: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
                        {u.url && <img src={u.url} alt="" width="64" height="48" style={{ objectFit: 'cover', borderRadius: 6 }} />}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="tiny" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name}</div>
                          {u.error ? (
                            <div className="tiny" style={{ color: '#a33b2e' }}>{u.error}</div>
                          ) : (
                            <div className="progress" aria-hidden="true" style={{ marginTop: 6 }}>
                              <span style={{ width: `${u.progress}%` }} />
                            </div>
                          )}
                        </div>
                        {u.url && (
                          <button
                            type="button"
                            className="btn btn--sm btn--light"
                            onClick={() => setForm((f) => ({ ...f, image: u.url! }))}
                          >
                            Main
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label className="field-label" htmlFor="f-specs">Spec rows (one per line, Label: value)</label>
                  <textarea id="f-specs" className="field" rows={4} value={form.specs} onChange={set('specs')} placeholder={'Land: 12,500 Sq.ft.\nHome: 2 BHK villa'} />
                </div>
                <div>
                  <label className="field-label">Gallery</label>
                  {galleryUrls.length === 0 && (
                    <p className="tiny" style={{ marginTop: 6 }}>No photos yet. Uploads above land here.</p>
                  )}
                  {galleryUrls.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      {galleryUrls.map((src) => (
                        <span key={src} style={{ position: 'relative', display: 'inline-block' }}>
                          <img src={src} alt="" width="72" height="54" style={{ objectFit: 'cover', borderRadius: 6, display: 'block' }} />
                          <button
                            type="button"
                            aria-label="Remove photo"
                            onClick={() =>
                              setForm((f) => ({
                                ...f,
                                gallery: f.gallery.split('\n').map((s) => s.trim()).filter((s) => s && s !== src).join('\n'),
                              }))
                            }
                            style={{
                              position: 'absolute', top: -8, right: -8, width: 20, height: 20,
                              borderRadius: '50%', border: 'none', background: '#a33b2e', color: '#fff',
                              fontSize: 12, lineHeight: 1, cursor: 'pointer',
                            }}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label className="field-label" htmlFor="f-amen">Amenities (comma separated)</label>
                  <input id="f-amen" className="field" value={form.amenities} onChange={set('amenities')} placeholder="Private pool, Orchard, Caretaker" />
                </div>
                <div>
                  <label className="field-label" htmlFor="f-book">Booking note</label>
                  <input id="f-book" className="field" value={form.bookingNote} onChange={set('bookingNote')} placeholder="10% of 18% GST" />
                </div>
              </div>
              <div>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={form.showShare}
                    onChange={(e) => setForm((f) => ({ ...f, showShare: e.target.checked }))}
                  />
                  Show the share calculator on the property page
                </label>
              </div>

              <div>
                <label className="field-label">Location</label>
                <LocationPicker
                  lat={location?.lat ?? null}
                  lng={location?.lng ?? null}
                  onChange={(v) =>
                    setLocation(
                      Number.isFinite(v.lat) && Number.isFinite(v.lng) ? v : null,
                    )
                  }
                />
              </div>

              <h3 className="h3" style={{ marginTop: 8 }}>Fractions</h3>
              <p className="tiny">Empty for sold-out properties. Fractions are removed when the status is sold out.</p>
              {fractions.map((f, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8, alignItems: 'end' }}>
                  <div>
                    <label className="field-label">Label</label>
                    <input
                      className="field" value={f.label} placeholder="1/12"
                      onChange={(e) => setFractions((prev) => prev.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                    />
                  </div>
                  <div>
                    <label className="field-label">Price (Rs)</label>
                    <input
                      className="field" inputMode="numeric" value={f.price} placeholder="6500000"
                      onChange={(e) => setFractions((prev) => prev.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                    />
                  </div>
                  <div>
                    <label className="field-label">Units</label>
                    <input
                      className="field" inputMode="numeric" value={f.units}
                      onChange={(e) => setFractions((prev) => prev.map((x, j) => (j === i ? { ...x, units: e.target.value } : x)))}
                    />
                  </div>
                  <button
                    type="button" className="btn btn--sm btn--light"
                    onClick={() => setFractions((prev) => prev.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <div>
                <button
                  type="button" className="btn btn--sm btn--light"
                  onClick={() => setFractions((prev) => [...prev, { label: '', price: '', units: '1' }])}
                >
                  Add fraction row
                </button>
              </div>

              <button className="btn" type="submit" disabled={saving} style={{ marginTop: 8 }}>
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Add property'}
              </button>
                  </div>
                </form>
              </div>
            </div>
          )}
    </div>
  );
}
