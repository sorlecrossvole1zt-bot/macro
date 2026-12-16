import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { BottomNav, TABS } from './components/ui';
import { requestPersistentStorage } from './lib/db';
import { contextQuery, readContext } from './lib/journal';
import { dismissToast, subscribeToast, type Toast } from './lib/undo';
import { useRoute } from './router';
import { About } from './screens/About';
import { AddScreen } from './screens/AddScreen';
import { EntryScreen } from './screens/EntryScreen';
import { Foods } from './screens/Foods';
import { GoalsScreen } from './screens/GoalsScreen';
import { ProductForm } from './screens/ProductForm';
import { ProductScreen } from './screens/ProductScreen';
import { QuickAdd } from './screens/QuickAdd';
import { ScanScreen } from './screens/ScanScreen';
import { Settings } from './screens/Settings';
import { Stats } from './screens/Stats';
import { RingDefs, Today } from './screens/Today';

export function App() {
  const { path, params } = useRoute();

  useEffect(() => {
    requestPersistentStorage().catch(() => undefined);
  }, []);

  let screen: React.ReactNode;
  const m = path.match(/^\/p\/([^/]+)(\/modifier)?$/);
  const add = path.match(/^\/ajout\/([^/]+)$/);
  const entry = path.match(/^\/entree\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    screen = m[2] ? <ProductForm id={id} /> : <ProductScreen id={id} />;
  } else if (add) screen = <EntryScreen key={path} productId={decodeURIComponent(add[1])} params={params} />;
  else if (entry) screen = <EntryScreen key={path} entryId={decodeURIComponent(entry[1])} params={params} />;
  else if (path === '/ajouter') screen = <AddScreen key={params.toString()} params={params} />;
  else if (path === '/rapide') screen = <QuickAdd key={params.toString()} params={params} />;
  else if (path === '/scan') screen = <ScanScreen key="scan" manual={false} params={params} />;
  else if (path === '/code') screen = <ScanScreen key="code" manual params={params} />;
  else if (path === '/nouveau')
    screen = (
      <ProductForm
        code={params.get('code') ?? undefined}
        notFound={params.get('introuvable') === '1'}
        addContext={params.has('d') ? contextQuery(readContext(params)) : undefined}
      />
    );
  else if (path === '/objectifs') screen = <GoalsScreen first={params.get('premier') === '1'} />;
  else if (path === '/reglages') screen = <Settings />;
  else if (path === '/suivi') screen = <Stats params={params} />;
  else if (path === '/aliments') screen = <Foods />;
  else if (path === '/a-propos') screen = <About />;
  else screen = <Today key={params.get('d') ?? 'today'} params={params} />;

  const tab = TABS.some((t) => t.path === path) ? path : path === '' ? '/' : null;

  return (
    <>
      <div className="backdrop" aria-hidden="true" />
      <RingDefs />
      {screen}
      {tab && <BottomNav path={tab} />}
      <UpdateBanner />
      <ToastView />
    </>
  );
}

function ToastView() {
  const [toast, setToast] = useState<Toast | null>(null);
  useEffect(() => subscribeToast(setToast), []);
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.message}</span>
      {toast.undo && (
        <button
          className="link"
          onClick={async () => {
            await toast.undo?.();
            dismissToast();
          }}
        >
          Annuler
        </button>
      )}
    </div>
  );
}

/** Une nouvelle version est en ligne : on propose de recharger. */
function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // Vérifie s'il existe une nouvelle version à chaque retour dans l'app (iPhone : l'app reste souvent en arrière-plan).
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (document.visibilityState === 'visible' && navigator.onLine) registration.update().catch(() => undefined);
      };
      document.addEventListener('visibilitychange', check);
      setInterval(check, 60 * 60 * 1000);
    },
  });
  if (!needRefresh) return null;
  return (
    <div className="toast top" role="status">
      <span>Nouvelle version disponible</span>
      <button className="link" onClick={() => updateServiceWorker(true)}>
        Mettre à jour
      </button>
    </div>
  );
}
