import { useState } from 'react';
import { Scanner } from '../components/Scanner';
import { cleanBarcode, isValidGtin } from '../lib/barcode';
import { db, findByBarcode } from '../lib/db';
import { contextQuery, readContext } from '../lib/journal';
import { fetchOffProduct } from '../lib/off';
import { back, go } from '../router';

type Phase =
  | { kind: 'scan' }
  | { kind: 'loading'; code: string }
  | { kind: 'message'; code: string; text: string; canRetry: boolean };

export function ScanScreen({ manual, params }: { manual: boolean; params: URLSearchParams }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'scan' });
  // Venu de « Ajouter » : après le scan, on passe directement à la quantité.
  const ctx = params.has('d') ? contextQuery(readContext(params)) : null;
  const openProduct = (id: string) =>
    go(ctx ? `/ajout/${encodeURIComponent(id)}?${ctx}` : `/p/${encodeURIComponent(id)}`, true);
  const newForm = (code: string, notFound: boolean) =>
    go(`/nouveau?code=${code}${notFound ? '&introuvable=1' : ''}${ctx ? `&${ctx}` : ''}`, true);
  const [typed, setTyped] = useState('');
  const [checksumWarning, setChecksumWarning] = useState(false);

  async function lookup(raw: string) {
    const code = cleanBarcode(raw);
    if (!code) return;
    setPhase({ kind: 'loading', code });
    // 1. Déjà enregistré sur ce téléphone ? (marche hors ligne)
    const local = await findByBarcode(code);
    if (local) return openProduct(local.id);
    // 2. Sinon, Open Food Facts.
    const r = await fetchOffProduct(code);
    switch (r.status) {
      case 'found':
        await db.products.put(r.product);
        return openProduct(r.product.id);
      case 'not_found':
        return newForm(code, true);
      case 'offline':
        return setPhase({
          kind: 'message',
          code,
          text: 'Hors ligne, et ce produit n’est pas encore enregistré sur ton téléphone.',
          canRetry: true,
        });
      case 'rate_limited':
        return setPhase({
          kind: 'message',
          code,
          text: `Trop de recherches d’affilée (limite d’Open Food Facts). Réessaie dans ${Math.ceil(r.retryInMs / 1000)} s.`,
          canRetry: true,
        });
      default:
        return setPhase({ kind: 'message', code, text: r.message, canRetry: true });
    }
  }

  function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    const code = cleanBarcode(typed);
    if (!code) return;
    if (!isValidGtin(code) && !checksumWarning) {
      setChecksumWarning(true);
      return;
    }
    lookup(code);
  }

  return (
    <div className="screen">
      <header className="bar">
        <button className="link" onClick={() => back()}>
          ‹ Retour
        </button>
        <h1>{manual ? 'Saisir un code' : 'Scanner'}</h1>
        <span />
      </header>

      {phase.kind === 'scan' && !manual && <Scanner onDetect={lookup} />}

      {phase.kind === 'loading' && (
        <div className="card center">
          <p>Recherche du code {phase.code}…</p>
        </div>
      )}

      {phase.kind === 'message' && (
        <div className="card">
          <p>{phase.text}</p>
          <div className="stack">
            {phase.canRetry && (
              <button className="btn" onClick={() => lookup(phase.code)}>
                Réessayer
              </button>
            )}
            <button className="btn primary" onClick={() => newForm(phase.code, false)}>
              Remplir depuis l’étiquette
            </button>
            <button className="btn" onClick={() => setPhase({ kind: 'scan' })}>
              Scanner un autre produit
            </button>
          </div>
        </div>
      )}

      {phase.kind === 'scan' && (
        <form className="card" onSubmit={submitTyped}>
          <label className="field">
            <span>Code-barres (chiffres sous les barres)</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              autoFocus={manual}
              placeholder="ex. 4056489123456"
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setChecksumWarning(false);
              }}
            />
          </label>
          {checksumWarning && (
            <p className="note">Ce code semble mal recopié (chiffre de contrôle). Vérifie-le, ou valide à nouveau pour chercher quand même.</p>
          )}
          <button className="btn primary" type="submit" disabled={!cleanBarcode(typed)}>
            Chercher
          </button>
        </form>
      )}
    </div>
  );
}
