import { useEffect, useState } from 'react';
import { CIQUAL_CREDIT, CIQUAL_URL } from '../lib/ciqual';
import { requestPersistentStorage } from '../lib/db';
import { back } from '../router';

declare const __APP_VERSION__: string;

export function About() {
  const [persisted, setPersisted] = useState<boolean | null | undefined>(undefined);
  const [usage, setUsage] = useState<string | null>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted);
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} Mo`);
    });
  }, []);

  return (
    <div className="screen">
      <header className="bar">
        <button className="link" onClick={() => back()}>
          ‹ Retour
        </button>
        <h1>Infos</h1>
        <span />
      </header>

      <section className="card">
        <h3>Tes données</h3>
        <p>Tout reste sur cet appareil (aucun compte, aucun serveur).</p>
        <p>
          Stockage persistant :{' '}
          <strong>{persisted === undefined ? '…' : persisted ? 'activé' : persisted === null ? 'non géré' : 'non accordé'}</strong>
          {usage && <span className="muted"> · {usage} utilisés</span>}
        </p>
        {persisted === false && (
          <button className="btn" onClick={() => requestPersistentStorage().then((r) => setPersisted(r))}>
            Demander le stockage persistant
          </button>
        )}
        <p className="muted small">
          Sur iPhone, installe l’app sur l’écran d’accueil (Partager › Sur l’écran d’accueil) : Safari garde alors les
          données bien plus sûrement.
        </p>
      </section>

      <section className="card">
        <h3>Sources des données</h3>
        <p>
          Produits emballés :{' '}
          <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">
            Open Food Facts
          </a>
          , base collaborative sous{' '}
          <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
            licence ODbL
          </a>{' '}
          (contenus sous DbCL, images sous CC BY-SA). Les données peuvent contenir des erreurs.
        </p>
        <p>
          Aliments bruts :{' '}
          <a href={CIQUAL_URL} target="_blank" rel="noreferrer">
            {CIQUAL_CREDIT}
          </a>{' '}
          (version du 3 novembre 2025,{' '}
          <a href="https://doi.org/10.57745/RDMHWY" target="_blank" rel="noreferrer">
            doi:10.57745/RDMHWY
          </a>
          ), sous Licence Ouverte Etalab 2.0. Valeurs pour 100 g ; protéines N × 6,25 et énergie selon le règlement UE
          1169/2011, comme sur les étiquettes. « traces » et « &lt; x » comptent pour 0 dans les totaux, qui sont alors des
          minimums.
        </p>
        <p className="muted small">
          Chaque valeur affiche sa source : Open Food Facts, Ciqual, Étiquette (saisie par toi), Corrigé par toi, Estimé
          (repas dehors), Converti (kcal ↔ kJ, 1 kcal = 4,184 kJ). Une valeur absente est « inconnue », jamais 0.
        </p>
      </section>

      <p className="attribution">Macro v{__APP_VERSION__}</p>
    </div>
  );
}
