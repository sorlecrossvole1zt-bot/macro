import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { MealPicker, useOnline } from '../components/ui';
import { ciqualId, ciqualProduct, loadCiqual, type CiqualFood } from '../lib/ciqual';
import { db, keepProduct } from '../lib/db';
import { contextQuery, dayLabel, entryFromProduct, formatAmount, MEAL_LABELS, readContext, type AddContext } from '../lib/journal';
import { checkCoherence, formatNV } from '../lib/nutrients';
import { searchOff, type OffSearch } from '../lib/off';
import type { Product } from '../lib/product';
import { normalize, searchList } from '../lib/text';
import { showToast } from '../lib/undo';
import { back, go } from '../router';

type Tab = 'recents' | 'favoris';

export function AddScreen({ params }: { params: URLSearchParams }) {
  const [ctx, setCtx] = useState<AddContext>(() => readContext(params));
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('recents');
  const q = contextQuery(ctx);

  // Garde le repas choisi dans l'adresse (retour arrière, écrans suivants).
  useEffect(() => {
    history.replaceState(null, '', `#/ajouter?${q}`);
  }, [q]);

  const open = (p: Product) => go(`/ajout/${encodeURIComponent(p.id)}?${q}`);

  return (
    <div className="screen">
      <header className="bar">
        <button className="link" onClick={() => back()}>
          ‹ Journal
        </button>
        <h1>Ajouter</h1>
        <span />
      </header>

      <section className="card">
        <p className="muted small center">{dayLabel(ctx.date)}</p>
        <MealPicker value={ctx.meal} onChange={(meal) => setCtx({ ...ctx, meal })} />
      </section>

      <SearchBox query={query} setQuery={setQuery} open={open} />

      {query.trim() === '' && (
        <>
          <div className="row actions">
            <button className="btn primary" onClick={() => go(`/scan?${q}`)}>
              Scanner
            </button>
            <button className="btn" onClick={() => go(`/rapide?${q}`)}>
              Repas dehors
            </button>
            <button className="btn" onClick={() => go(`/nouveau?${q}`)}>
              Fiche
            </button>
          </div>

          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'recents'} className={tab === 'recents' ? 'on' : ''} onClick={() => setTab('recents')}>
              Récents
            </button>
            <button role="tab" aria-selected={tab === 'favoris'} className={tab === 'favoris' ? 'on' : ''} onClick={() => setTab('favoris')}>
              Favoris
            </button>
          </div>
          <QuickList tab={tab} ctx={ctx} open={open} />
        </>
      )}
    </div>
  );
}

/** Récents ou favoris, avec un bouton « + » qui ajoute directement la dernière quantité. */
function QuickList({ tab, ctx, open }: { tab: Tab; ctx: AddContext; open: (p: Product) => void }) {
  const products = useLiveQuery(
    () =>
      tab === 'recents'
        ? db.products.orderBy('lastUsedAt').reverse().limit(40).toArray()
        : db.products
            .filter((p) => !!p.favorite)
            .toArray()
            .then((l) => l.sort((a, b) => a.name.localeCompare(b.name, 'fr'))),
    [tab],
    null,
  );
  const [added, setAdded] = useState<Set<string>>(new Set());
  if (products === null) return null;
  if (products.length === 0)
    return (
      <p className="card muted">
        {tab === 'recents'
          ? 'Les aliments que tu ajoutes apparaîtront ici, avec leur dernière quantité.'
          : 'Aucun favori. Touche ☆ sur une fiche produit pour l’ajouter ici.'}
      </p>
    );

  async function quickAdd(p: Product) {
    const portion = p.lastQty?.portionId ? p.portions.find((x) => x.id === p.lastQty!.portionId) : undefined;
    if (!p.lastQty || (p.lastQty.portionId && !portion)) return open(p);
    const entry = entryFromProduct(p, p.lastQty.amount, portion, ctx.date, ctx.meal);
    await db.entries.add(entry);
    await db.products.update(p.id, { lastUsedAt: Date.now() });
    setAdded((s) => new Set(s).add(p.id));
    showToast(`${p.name} : ${formatAmount(entry)} → ${MEAL_LABELS[ctx.meal].toLowerCase()}`, () =>
      db.entries.delete(entry.id).then(() =>
        setAdded((s) => {
          const n = new Set(s);
          n.delete(p.id);
          return n;
        }),
      ),
    );
  }

  return (
    <section className="card">
      <ul className="list">
        {products.map((p) => (
          <li key={p.id}>
            <button className="item" onClick={() => open(p)}>
              <ProductLabel p={p} />
            </button>
            {p.lastQty && (
              <button
                className={`plus ${added.has(p.id) ? 'done' : ''}`}
                aria-label={`Ajouter ${p.name}, même quantité que la dernière fois`}
                onClick={() => quickAdd(p)}
              >
                {added.has(p.id) ? '✓' : '+'}
              </button>
            )}
          </li>
        ))}
      </ul>
      {tab === 'recents' && <p className="muted small">« + » ajoute la même quantité que la dernière fois.</p>}
    </section>
  );
}

function ProductLabel({ p, extra }: { p: Product; extra?: string }) {
  const last = p.lastQty
    ? formatAmount({
        amount: p.lastQty.amount,
        unit: p.unit,
        portion: p.portions.find((x) => x.id === p.lastQty?.portionId),
      })
    : null;
  return (
    <span>
      {p.favorite && '★ '}
      {p.name}
      {p.state && <span className="badge strong">{p.state}</span>}
      {checkCoherence(p.nutrients).status === 'warning' && <span className="badge">à vérifier</span>}
      <br />
      <span className="muted small">
        {[p.brand, extra, `${formatNV('energyKcal', p.nutrients.energyKcal)} / 100 ${p.unit}`, last && `dernière fois ${last}`]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </span>
  );
}

function SearchBox({
  query,
  setQuery,
  open,
}: {
  query: string;
  setQuery: (s: string) => void;
  open: (p: Product) => void;
}) {
  const products = useLiveQuery(() => db.products.toArray(), [], []);
  const [ciqual, setCiqual] = useState<CiqualFood[] | null>(null);
  const [ciqualError, setCiqualError] = useState(false);
  const [off, setOff] = useState<{ q: string; result: OffSearch | 'loading'; cachedAt?: number } | null>(null);
  const online = useOnline();

  useEffect(() => {
    loadCiqual().then(setCiqual, () => setCiqualError(true));
  }, []);

  const trimmed = query.trim();
  // Recherche locale (fiches gardées + Ciqual) : instantanée, sans réseau.
  const mine = useMemo(
    () => searchList(products, trimmed, (p) => `${p.name} ${p.brand ?? ''}`, 15),
    [products, trimmed],
  );
  const raw = useMemo(() => (ciqual ? searchList(ciqual, trimmed, (f) => f.words, 30) : []), [ciqual, trimmed]);
  const mineIds = new Set(mine.map((p) => p.id));

  // Open Food Facts : uniquement quand on valide (limite de 10 recherches par minute).
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    if (trimmed.length < 2) return;
    const key = normalize(trimmed);
    const cached = await db.searches.get(key);
    // Même recherche il y a moins d'un jour : pas besoin de redemander.
    if (cached && (Date.now() - cached.at < 86_400_000 || !navigator.onLine)) {
      setOff({ q: trimmed, result: { status: 'ok', products: cached.products, count: cached.count }, cachedAt: cached.at });
      return;
    }
    setOff({ q: trimmed, result: 'loading' });
    const result = await searchOff(trimmed);
    if (result.status === 'ok') {
      await db.searches.put({ q: key, at: Date.now(), products: result.products, count: result.count });
      setOff({ q: trimmed, result });
    } else if (cached) {
      setOff({ q: trimmed, result: { status: 'ok', products: cached.products, count: cached.count }, cachedAt: cached.at });
    } else setOff({ q: trimmed, result });
  }

  async function openCiqual(f: CiqualFood) {
    open(await keepProduct(ciqualProduct(f)));
  }
  async function openOff(p: Product) {
    open(await keepProduct(p));
  }

  const offShown = off && off.q === trimmed ? off : null;

  return (
    <>
      <form className="searchbar" onSubmit={submit} role="search">
        <input
          type="search"
          enterKeyHint="search"
          placeholder="Riz, skyr, poulet…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Rechercher un aliment"
        />
        {trimmed && (
          <button className="btn primary" type="submit">
            Chercher
          </button>
        )}
      </form>

      {trimmed !== '' && (
        <>
          {mine.length > 0 && (
            <section className="card">
              <h3>Mes aliments</h3>
              <ul className="list">
                {mine.map((p) => (
                  <li key={p.id}>
                    <button className="item" onClick={() => open(p)}>
                      <ProductLabel p={p} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h3>Aliments bruts (Ciqual)</h3>
            {ciqualError && <p className="muted">Table Ciqual indisponible. Recharge l’app une fois en ligne.</p>}
            {!ciqual && !ciqualError && <p className="muted">Chargement…</p>}
            {ciqual && raw.filter((f) => !mineIds.has(ciqualId(f.code))).length === 0 && (
              <p className="muted small">Aucun aliment brut ne correspond.</p>
            )}
            <ul className="list">
              {raw
                .filter((f) => !mineIds.has(ciqualId(f.code)))
                .map((f) => (
                  <li key={f.code}>
                    <button className="item" onClick={() => openCiqual(f)}>
                      <span>
                        {f.name}
                        {f.state && <span className="badge strong">{f.state}</span>}
                        <br />
                        <span className="muted small">{formatNV('energyKcal', f.nutrients.energyKcal)} / 100 g</span>
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>

          <section className="card">
            <h3>Produits du commerce (Open Food Facts)</h3>
            {!offShown && (
              <button className="btn" onClick={submit} disabled={trimmed.length < 2}>
                Chercher « {trimmed} » dans Open Food Facts
              </button>
            )}
            {!offShown && !online && <p className="muted small">Hors ligne : seules les recherches déjà faites sont disponibles.</p>}
            {offShown?.result === 'loading' && <p className="muted">Recherche…</p>}
            {offShown && offShown.result !== 'loading' && <OffResults result={offShown.result} cachedAt={offShown.cachedAt} openOff={openOff} />}
            <p className="muted small">Astuce : ajoute la marque (« skyr milbona »). Le scan reste le plus sûr.</p>
          </section>
        </>
      )}
    </>
  );
}

function OffResults({ result, cachedAt, openOff }: { result: OffSearch; cachedAt?: number; openOff: (p: Product) => void }) {
  if (result.status === 'rate_limited')
    return <p className="muted">Trop de recherches d’affilée. Réessaie dans {Math.ceil(result.retryInMs / 1000)} s.</p>;
  if (result.status === 'offline') return <p className="muted">Hors ligne, et cette recherche n’a jamais été faite.</p>;
  if (result.status === 'error') return <p className="muted">{result.message}</p>;
  if (result.products.length === 0) return <p className="muted">Aucun produit trouvé.</p>;
  return (
    <>
      {cachedAt && (
        <p className="muted small">Résultats gardés du {new Date(cachedAt).toLocaleDateString('fr-FR')}.</p>
      )}
      <ul className="list">
        {result.products.map((p) => (
          <li key={p.id}>
            <button className="item" onClick={() => openOff(p)}>
              <span>
                {p.name}
                {checkCoherence(p.nutrients).status === 'warning' && <span className="badge">à vérifier</span>}
                <br />
                <span className="muted small">
                  {[p.brand, `${formatNV('energyKcal', p.nutrients.energyKcal)} / 100 ${p.unit}`].filter(Boolean).join(' · ')}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {result.count > result.products.length && (
        <p className="muted small">
          {result.products.length} premiers sur {result.count}. Précise ta recherche si besoin.
        </p>
      )}
    </>
  );
}
