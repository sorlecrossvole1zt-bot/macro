import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { requestPersistentStorage } from './lib/db';
import { dismissToast, subscribeToast, type Toast } from './lib/undo';
import { useRoute } from './router';
import { About } from './screens/About';
import { Home } from './screens/Home';
import { ProductForm } from './screens/ProductForm';
import { ProductScreen } from './screens/ProductScreen';
import { ScanScreen } from './screens/ScanScreen';

export function App() {
  const { path, params } = useRoute();

  useEffect(() => {
    requestPersistentStorage().catch(() => undefined);
  }, []);

  let screen: React.ReactNode;
  const m = path.match(/^\/p\/([^/]+)(\/modifier)?$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    screen = m[2] ? <ProductForm id={id} /> : <ProductScreen id={id} />;
  } else if (path === '/scan') screen = <ScanScreen key="scan" manual={false} />;
  else if (path === '/code') screen = <ScanScreen key="code" manual />;
  else if (path === '/nouveau')
    screen = <ProductForm code={params.get('code') ?? undefined} notFound={params.get('introuvable') === '1'} />;
  else if (path === '/a-propos') screen = <About />;
  else screen = <Home />;

  return (
    <>
      {screen}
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
